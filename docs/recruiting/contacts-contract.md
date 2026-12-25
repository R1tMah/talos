# Contacts contract (9F) — v1

**SQL** `supabase/migrations/20261224220000_contacts.sql`. **TypeScript** `lib/contacts/`.
**Checks** `scripts/check-contacts.mjs` (PGlite), `tests/db/contacts.sql` (prod, after the
migration ships), `tests/unit/contacts.test.ts`. **Audit** [9f-audit.md](9f-audit.md). **Review (9F-06)** [9f-review.md](9f-review.md).

Builds on the [opportunity contract](opportunity-contract.md) (§4 IDs, §8 scoping). That file's
§1 lists Contacts as "9E"; in the current plan **Contacts is 9F**.

A lightweight, private place to remember people, conversations and next actions during a job
search. **Not a CRM**: no pipelines of people, scores, outreach targets, streaks, imports, inbox
reading, scraping or anything sent. Manual entry is the whole feature. The default path: **add a
contact → link them to a job → log a conversation → set a follow-up → complete it.**

## 1. Model

| Table | What it is |
|---|---|
| `contacts` | A person the user added by hand. `reminder_id` is the **next planned follow-up**. |
| `contact_opportunities` | One contact ↔ one opportunity, with an optional short note. |
| `contact_interactions` | A dated conversation, message or meeting the user records. |

Nothing existing changed: no column on `reminders`, `applications`, `application_reminders`,
`callbacks` or `interview_events`; no backfill; nothing derived from free text anywhere.

### `contacts`

| Column | Type | Rule |
|---|---|---|
| `id`, `user_id` | uuid | `default_user_id()`, RLS `owner_all`. |
| `name` | text | Required, trimmed, non-blank, ≤200. |
| `organization`, `role` | text null | Trimmed, ≤200. Optional: a referral may be a friend with no organization. |
| `kind` | text null | `recruiter`, `referral`, `alumni`, `hiring_manager`, `other` (`CONTACT_KINDS`: Recruiter, Referral, Alum, Hiring manager, Other). Optional. |
| `email` | text null | `x@y` shape, no spaces, ≤320. |
| `phone` | text null | At least three digits, one line, ≤50. |
| `link` | text null | No spaces, ≤2,048 (a bare `linkedin.com/in/…` is fine). |
| `notes` | text null | The user's words **verbatim** (not trimmed), ≤20,000; whitespace-only saves as none. Private. |
| `reminder_id` | uuid null → `reminders` | The follow-up last set. It's the **next planned action only while that reminder is open** (not done, not dismissed). |
| `archived_at`, `deleted_at` | timestamptz null | Archived / removed (soft). |
| `created_at`, `updated_at` | timestamptz | `updated_at` moves on every change. |

The ways of reaching someone are **never verified and never used to send anything**.

### `contact_opportunities`

| Column | Rule |
|---|---|
| `contact_id` | The contact. Immutable. |
| `opportunity_id` | Contract §4: `opportunity_id(<application or to-apply id>)` at insert, read back through `opportunity_id(stored)`. Applying a saved role needs no move. Immutable. |
| `relationship` | Optional short note ("referred me", "recruiter"), trimmed, ≤200. Editable. |
| `deleted_at` | Unlink is soft. |

**At most one live link per contact and opportunity.** The unique index
`(user_id, contact_id, opportunity_id) where deleted_at is null` holds it for stored ids;
`link_contact_opportunity` also compares *resolved* ids under a lock on the contact, so two
to-apply ids one application absorbed can't make two links. A contact may have no links.

### `contact_interactions`

| Column | Rule |
|---|---|
| `contact_id` | Immutable. |
| `occurred_on` | Logical date, required. |
| `kind` | `message_sent`, `message_received`, `call`, `meeting`, `coffee_chat`, `other` (`INTERACTION_KINDS`). |
| `summary` | Verbatim, optional, ≤20,000. |
| `opportunity_id` | Optional; same rule as links. |
| `deleted_at` | Remove is soft. |

**Last contact** = the latest `occurred_on` among the contact's live interactions. Never stored,
always derived (`lastContactOn`), so removing or undoing an interaction moves it back.

### Integrity triggers

Foreign keys skip RLS, so the triggers (security invoker) refuse, also for a direct PostgREST
write: a `reminder_id` that isn't the caller's reminder (`contacts_guard`, 23503); a link or
interaction whose contact isn't the caller's, or whose opportunity doesn't resolve for the
caller (`contact_opportunities_guard`, `contact_interactions_guard`, 23503); changing a link's
contact or opportunity, an interaction's contact, or any row's `user_id` / `created_at` (23514).
A reference is checked only when set or changed, so Undo can write back rows whose job was
removed since.

## 2. Write functions (SQL)

All are security invoker (RLS applies), log one `public.actions` row per row changed, take a
trailing `p_tool text default 'manual'`, and return jsonb:

- `{ status: 'saved', row, action_id, action_ids }`. `action_ids` lists every action **in the
  order written**; `action_id` is the last (null, with `[]`, when nothing changed). Undo them
  newest first (`undo_actions(reverse(action_ids), action_id)`; `announceWrite` does).
- `{ status: 'not_found' }`: no such live row the caller can see, a removed contact (for any write
  on it or its links and interactions), or an opportunity id that doesn't resolve for the caller.
  This is also the cross-user guard.
- `{ status: 'invalid', detail }`: `detail` is a sentence to show.
- `{ status: 'already_linked', row }` (link only): `row` is the existing live link. Nothing written.

| Function | Does | Row | Actions | invalid when |
|---|---|---|---|---|
| `add_contact(p_name, p_organization?, p_role?, p_kind?, p_email?, p_phone?, p_link?, p_notes?)` | New contact. | contact | 1 | no name; too long; bad kind; email/phone/link shape |
| `update_contact(p_contact_id, p_name, p_organization, p_role, p_kind, p_email, p_phone, p_link, p_notes)` | Saves **every field as given** (null/blank clears an optional one). Archived contacts too. | contact | 0–1 | as add |
| `archive_contact(p_contact_id, p_archived default true)` | Archive / unarchive. | contact | 0–1 | — |
| `remove_contact(p_contact_id)` | Soft delete; an open follow-up is dismissed first. | contact | 1, or 2 (reminder dismissed, then contact) | — |
| `set_contact_follow_up(p_contact_id, p_body, p_due, p_date)` | `add_reminder(p_body, p_due, p_date)` as it is, then points `reminder_id` at it. Also returns `reminder`. Archived contacts too. | contact | 2 (reminder insert, then contact) | blank body; body >2,000; no `p_date`; **the contact already has an open follow-up** |
| `clear_contact_follow_up(p_contact_id)` | Dismisses an open follow-up, then clears `reminder_id`. A done/dismissed one is only unpointed. Nothing set: no action. | contact | 0, 1 or 2 | — |
| `link_contact_opportunity(p_contact_id, p_record_id, p_relationship?)` | Links to the opportunity of any application or to-apply id. A removed link for the same pair is **brought back** (an update) rather than a second row made. | link | 0 (`already_linked`) or 1 | relationship >200 |
| `set_contact_link_relationship(p_link_id, p_relationship)` | The note; blank clears. | link | 0–1 | >200 |
| `unlink_contact_opportunity(p_link_id)` | Soft delete of the link. | link | 1 | — |
| `add_contact_interaction(p_contact_id, p_occurred_on, p_kind, p_summary?, p_record_id?)` | New interaction; `p_record_id` optional. | interaction | 1 | no date; bad kind; summary >20,000 |
| `update_contact_interaction(p_interaction_id, p_occurred_on, p_kind, p_summary, p_record_id)` | Every field as given; `p_record_id` null unlinks the job; one resolving to the stored opportunity keeps the stored id. | interaction | 0–1 | as add |
| `remove_contact_interaction(p_interaction_id)` | Soft delete. | interaction | 1 | — |

Internal helpers granted to `authenticated` because the writes call them as the caller (they
read nothing): `contact_fields_problem`, `contact_clean`, `contact_interaction_problem`.

**Why one SQL function for a follow-up** (rather than `nextActionApi`'s two calls): the link can't
fail after the reminder is made, so no stray reminder is ever left on the Reminders screen, and
the two actions come back together for one Undo. Refusing a second open follow-up means no
reminder is ever orphaned: change it with `update_reminder` or complete it first.

## 3. Reads (SQL)

| Function | Returns |
|---|---|
| `list_opportunity_contacts(p_record_id)` | `setof contact_opportunities`: live links of that record's opportunity whose contact isn't removed (archived included), oldest first. Works with either the application or the to-apply id, before and after applying. Another user's id → empty. |
| `resolve_opportunity_ids(p_ids uuid[])` | `(stored_id, opportunity_id)`: stored ids as they resolve now, for reading against `opportunities_v1`; ones that don't resolve for the caller are left out. |

Everything else is read straight from the tables (RLS) and `opportunities_v1`.

## 4. The reminder seam

- A follow-up **is** an ordinary `public.reminders` row in the user's words with the due date
  they picked (or none). It shows on Reminders, the Tabs banner, Home, the weekly email, the EOD
  card and the overdue push like any reminder (the push opens `/tabs`), and MCP's
  `list_reminders` / `complete_reminder` and chat see it like any reminder, by its words only.
- **Completing** it is the existing `complete_reminder`, from anywhere. The contact row doesn't
  change; its next planned action is derived as "its reminder while open", so it becomes none.
  Dismissing works the same way. Editing is `update_reminder` (`contactsApi.changeFollowUp`).
- Completing **does not** create an interaction. The screen may offer "log this conversation"
  as a separate, user-chosen step.
- 9F alters none of `reminders`, `add_reminder`, `update_reminder`, `complete_reminder`,
  `dismiss_reminder`, `open_reminders` (a unit test checks the migration doesn't).

## 5. Archive and remove

- **Archive** hides the contact from the default list and pickers (the screens' rule:
  `contact.archived`). Its links, interactions and an open follow-up stay exactly as they are: the
  reminder still shows on Reminders. A job page still lists an archived contact, flagged.
- **Remove** (soft delete) leaves link and interaction rows as they are (they hide with it: no
  loader returns them) and **dismisses an open follow-up in the same logged write**, so one Undo
  brings back both the contact and the reminder. A done follow-up is left as it is.
- **Removing an application or opportunity never touches contacts.** Its links stay, and stop
  resolving: `opportunities_v1` no longer has the job, so `loadContactOpportunities` leaves it out.
- **Undo**: every write above is undoable, multi-row writes as one. Undo of an insert soft-deletes;
  of a removal, restores. Undo of an unlink after the same pair was linked again is a conflict
  (the link row was brought back and changed since), never a duplicate. Action descriptions name
  kinds only ("contact", "contact's job link", "contact conversation"); a follow-up's toast names
  the reminder by its words, as any reminder's does.

## 6. Duplicates

Contacts are **never merged or auto-deduped**. Before adding, the screen calls
`findDuplicateContacts({ name, organization, email }, contacts)` and offers "use the existing
contact". A match is the same email (case ignored), or the same name (accents, case and spacing
ignored) unless both have an organization and they differ. Order: same email, then same name and
organization, then same name only. Archived contacts are offered too (the user may unarchive).
For links, the database itself refuses a second live link (`already_linked`).

## 7. TypeScript (`lib/contacts/`, one export per file)

Types (`Contact.ts`): `ContactKind`, `InteractionKind`, `Contact`, `ContactInteraction`,
`ContactFollowUp` (`{ id, body, due, surface }`), `ContactLink`, `ContactListItem`
(`{ contact, lastContactOn, followUp }`), `LinkedOpportunity`, `ContactDetail`,
`OpportunityContact`. `ContactLoad<T>` = `ready | unavailable | not_found | failed(reason)`;
`unavailable` = the migration isn't on this database (locally, on `localhost:3100`, on staging
until it ships): hide the feature, don't fail the screen. `reason` names a table or function,
never a person.

**Loaders** (client; each takes an optional Supabase client last):

| Function | Data |
|---|---|
| `loadContacts()` | `ContactListItem[]`: every contact not removed (archived flagged), by name (accents/case ignored), with last contact and open follow-up. |
| `loadContact(contactId)` | `ContactDetail`: + interactions newest first and live jobs; `not_found` when removed or not the caller's. |
| `loadContactOpportunities(contactId)` | `LinkedOpportunity[]`, oldest link first, resolved through `resolve_opportunity_ids` and `opportunities_v1`; removed jobs left out. |
| `loadOpportunityContacts(recordId)` | `OpportunityContact[]` for a job page (application or to-apply id), with each contact's last contact and open follow-up. |

**Writes** (`contactsApi`, client). Each returns `ContactWrite` = `saved { row, reminder, actionId,
actionIds } | already_linked { row } | not_found | invalid { detail } | unavailable | failed`, and
on a saved change shows the Undo toast (`announceWrite`, every action of the write, newest first)
and calls `dataChanged()`.

| Method | SQL |
|---|---|
| `add(fields)` / `update(id, fields)` | `add_contact` / `update_contact` (update sends every field) |
| `archive(id, archived?)` / `remove(id)` | `archive_contact` / `remove_contact` |
| `setFollowUp(id, body, due, today)` / `clearFollowUp(id)` | `set_contact_follow_up` / `clear_contact_follow_up` |
| `changeFollowUp(followUp, body, due)` / `completeFollowUp(followUp)` | `update_reminder` / `complete_reminder` (`generalRemindersApi`) |
| `link(id, recordId, relationship?)` / `setRelationship(linkId, text)` / `unlink(linkId)` | `link_contact_opportunity` / `set_contact_link_relationship` / `unlink_contact_opportunity` |
| `addInteraction(id, fields)` / `updateInteraction(id, fields)` / `removeInteraction(id)` | `add_contact_interaction` / `update_contact_interaction` / `remove_contact_interaction` |

**Pure helpers**: `searchContacts(rows, query, of?)` (every word in name, organization, role or
notes; accents and case ignored), `foldText`, `lastContactOn`, `followUpFrom`,
`findDuplicateContacts`, `contactFrom`, `interactionFrom`, `contactLinkFrom`,
`parseContactWrite`, `CONTACT_KINDS`, `INTERACTION_KINDS`.

**Export**: `lib/exports/contacts.ts` (Settings > Export, Recruiting, by name), with a
`settingsOnly` reason until `9f-contacts` puts `<ExportButton tab="contacts" />` on the Contacts
screen and removes that reason. Download backup includes the three tables.

## 8. Privacy and scoping

- Every row has `user_id` and `owner_all` RLS; writes are security invoker; the triggers refuse
  references to another user's reminder, contact or opportunity. No DELETE grant.
- **Rule: contacts are not added to the AI chat context, MCP tools, the Claude connector, the
  review packet, the weekly email or any AI path in this phase** (a unit test checks those
  folders don't name them). A later branch may add *opt-in* tools, by its own contract update.
- Notes and summaries are verbatim and private; errors name ids and tables only; toasts name kinds.
- No-AI mode, owner restrictions and existing integrations are untouched: nothing here calls a model.

## 9. Module ownership (wave 2)

| Builder | Owns |
|---|---|
| `9f-contacts` | Contacts screen (`app/tabs/contacts/**`), contact page, add/edit sheet, interaction log UI, follow-up UI on the contact page, Contacts card in Recruiting, export button |
| `9f-job-contacts` | Contacts section on the job page (one line in `components/resume/JobPage.tsx`), link-existing picker and quick-add from a job, upcoming contact follow-ups on the job page |

Both may:

- add screens, components, hooks and pure helpers that call the loaders and `contactsApi` above;
- add new files under `lib/contacts/` (one export per file);
- add a new migration with **new** read functions if a screen needs one, keyed as here.

They may not:

- change this migration, the three tables' columns or triggers (a change is a new migration and
  a contract update, by its own branch);
- alter `public.reminders` or its functions, or make a follow-up by any path other than
  `set_contact_follow_up`;
- create interactions automatically (not on completing a follow-up, not from callbacks, notes or
  interview events), import contacts, read an inbox, or send anything;
- merge or hide contacts as duplicates without the user choosing;
- expose contacts to chat, MCP, the connector, the review packet, the weekly email or any AI path;
- add scores, targets, streaks or outreach counts;
- change `lib/opportunity/**` or the opportunity contract §§1–8.

`9f-job-contacts` touches `JobPage.tsx` by one line (its section component); `9f-contacts` owns
the export button and drops the `settingsOnly` reason in the same change.

## 10. Rollout

**Risk categories** (CLAUDE.md): only **1**, the routine `undoable_table()` redefinition, copied
from `20261223170000_document_library.sql` plus 9E's four tables (`interview_events`,
`interview_event_changes`, `prep_activity_types`, `prep_entries`, from
`20261224210000_interview_events_prep_log.sql`, so the final definition keeps them whichever
branch merges first) and the three contact tables. New tables with their own RLS; no RLS change
on existing tables, no backfill, no cron, no provisioning, no constraint/drop/rename on existing
objects, no owner gate. Prod's current code is unaffected: nothing existing reads the new objects.

**Order**: after `20261224210000` (9E). It must reach **staging before wave 2's screens can be
tried there**; locally and on `localhost:3100` the loaders return `unavailable`.

**Rollback** (fix-forward): re-create `undoable_table()` without the three tables only after no
code writes them; drop the functions; leave the tables (soft-delete only; they hold the user's notes).
