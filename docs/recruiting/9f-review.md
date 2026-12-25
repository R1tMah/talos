# 9F-06 review: Contacts as one feature

The three 9F branches (`9f-foundation`, `9f-contacts`, `9f-job-contacts`) checked together after
their merge into prestaging. Contract: [contacts-contract.md](contacts-contract.md).

**What no check here could do:** no database the app can reach has `20261224220000_contacts`
yet (local `.env.local` and staging both answer PGRST205). Every database check below ran on
PGlite (the migrations replayed locally), and every screen check used fixture reads. **Nothing has
made a real write through the app.** The list under [Still needs staging](#still-needs-staging)
is what the owner should try once the migration is promoted.

How to re-run: `PGLITE_DIR=<dir with @electric-sql/pglite> node scripts/check-contacts.mjs`
(32 checks); `tests/db/contacts.sql` runs on PGlite after `tests/db/_setup.sql` (16 checks) and
on prod with `npm run test:db` once the migration ships.

## Fixed in this review

| Problem | Fix | Proof |
|---|---|---|
| A job page showed "Couldn’t load this job’s contacts" when `contacts` or `contact_interactions` was missing (only the RPC was checked for `unavailable`). | `loadOpportunityContacts` returns `unavailable` for either, so the section hides as it does without the migration. | `contacts.test.ts` › "unavailable without the migration…" (fails with the old loader). |
| The job page worded a follow-up's date as "Due Dec 20, 2026" even when overdue; the list and contact page say "Overdue, Dec 20" / "Due today". The list said "Follow up:", the job page "Follow-up:". | Job page uses `followUpDue` (full date on hover, as on the contact page); one spelling, "Follow-up:". | `jobContacts.test.ts` › "lists each linked contact…" (date pinned to Dec 31; fails with the old wording). |
| The Contacts export read conversations in one request, which the Data API silently cuts at 1,000 rows, and asked for every follow-up reminder in one URL. | Conversations read with `pageAll`; reminders with `readFollowUpReminders` (batches of 200). | Export snapshot unchanged (`exportAll.test.ts`); paging by reading (the shared fake doesn't cap rows). |

## Checks

| Check | Result | How verified |
|---|---|---|
| **Dedupe: Contacts screen** offers the existing contact before adding (archived included); Add anyway still adds | ✅ | `contactScreensRender.test.ts` › "adding someone who may already be there…" |
| **Dedupe: job page** offers the existing contact before New contact; Use this contact links it | ✅ | `jobContacts.test.ts` › "New contact: … a possible duplicate is offered first", "Add new contact anyway…" |
| No second live link for one contact and job: picker hides linked jobs; the job page marks linked contacts; the database refuses with `already_linked` | ✅ | `opportunityChoices` and `jobContactPickerRows` tests; `jobContacts.test.ts` › "shows \"already linked\"…"; PGlite "a second live link … already_linked", "a direct insert of a duplicate live link fails" |
| …also through ids that resolve to one job: a saved role then applied; two saved roles one application absorbed | ✅ | PGlite "a link to a saved role survives applying…" and **new** "two saved roles one application absorbed are one job…" (load-bearing: linking a different job instead fails it) |
| One contact on several jobs | ✅ | PGlite "one contact linked to two opportunities"; `tests/db/contacts.sql` |
| Saved role → applied: job page lists the same contacts from either id | ✅ | PGlite; `jobContacts.test.ts` › "a saved role shows the same contacts…" |
| Follow-up: set / change / complete / clear from the contact page | ✅ | PGlite set, change (update_reminder), complete, clear; `contactScreensRender.test.ts` › "Done completes…" |
| Follow-up: complete from the job page touches the contact's reminder only | ✅ | `jobContacts.test.ts` › "Complete marks the contact's own reminder done, never the job's next action" |
| Follow-up: complete or dismiss from Reminders / EOD / MCP clears the contact's next action with no contact write | ✅ | PGlite "set → complete (complete_reminder, as Reminders/MCP do)…"; `followUpFrom` test |
| Each place reflects the others | ✅ by reading | All three screens reload on `dataChanged`, which every contacts and reminders write fires (`useDocumentLoad`, `useJobContacts`, `useGeneralReminders`); other screens read on mount |
| **Unrelated reminders and job next actions untouched** | ✅ | PGlite "set → complete … other reminders untouched" and **new** "a contact's follow-up writes never touch a job's next action, and the job's never touch the contact's" (set, change, complete, set, clear + Undo, remove + Undo; load-bearing); `tests/db/contacts.sql` **new** check (load-bearing) |
| Existing reminder workflows | ✅ by reading | Reminders screen, Tabs banner, long-term tab, weekly email, EOD card and MCP `list_reminders` / `complete_reminder` read `reminders` / `open_reminders` with no join to an owner; the push tick's link lookup falls back to `/tabs` (`pushTick.test.ts`). None of `reminders` or its functions changed (`contacts.test.ts` › "the migration never redefines…") |
| Archive keeps links, conversations and the open follow-up; unarchive; Undo | ✅ | PGlite "archive leaves links…"; confirm copy in `contactScreensRender.test.ts` › "Archive says what stays…" |
| Remove dismisses the open follow-up; one Undo restores both; writes on a removed contact are `not_found` | ✅ | PGlite "remove a contact…", "remove with no open follow-up writes one action"; copy in "Remove says the open follow-up is dismissed too…" |
| Unlink is soft, with Undo; relinking brings the same row back | ✅ | PGlite "unlink is soft and undoable…"; `jobContacts.test.ts` › "Unlink soft-unlinks that link only…" |
| Account scoping | ✅ | PGlite isolation checks (reads, every write function, direct writes, anon). Every new query is a client read with the user's session (RLS `owner_all`) or a security-invoker function; no service-role or definer path reads contacts (export included) |
| No AI path sees contacts | ✅ | `contacts.test.ts` › "no chat, MCP, connector, review packet or weekly email code reads contacts" |
| 9F-05: nothing sent, imported, scraped or scheduled; no model | ✅ | **new** `contactsAcrossScreens.test.ts` › "contacts code makes no network call of its own…" (load-bearing). Email and phone are shown as text, never `mailto:`/`tel:` links; Done offers, never makes, a conversation (`contactScreensRender.test.ts`) |
| Words: profession-neutral, no scores, streaks, targets or cheering | ✅ | **new** `contactsAcrossScreens.test.ts` › "no scores, streaks, targets or cheering…" (load-bearing); copy read through. Kinds are Recruiter, Referral, Alum, Hiring manager, Other |
| Home: Recruiting shows Preparation and Contacts in a sensible order | ✅ | New accounts: Preparation after Callbacks, Contacts before Documents (**new** `contactsAcrossScreens.test.ts`; `seedGroups.test.ts`) |
| Home: an account arranged before 9E/9F gains both cards without losing anything | ✅ | **new** `contactsAcrossScreens.test.ts` › "shows Contacts and Preparation as cards of their own…" (load-bearing). As with Documents, they show as cards of their own after the saved ones, not inside the user's Recruiting group; moving them in would mean writing to each user's groups |
| `contactSubtitle` (kept the `""` version) | ✅ | All four callers guard an empty subtitle (`sub &&`, or `\|\| "Same name"`) |
| Mobile 390px and desktop 1280px: Contacts list (Current, Archived), contact page, Link a job picker, job page Contacts section | ✅ with fixtures | Headless Chrome on the merged tree, signed in to staging as the owner, contacts reads faked and every contacts write blocked: no horizontal overflow, no page errors, screenshots read |

## Left as is (noted)

- **A conversation saved against an absorbed to-apply id** (the second of two saved roles one
  application absorbed) isn't recognised as the linked job in the conversation's edit sheet: it
  shows "The job it was saved with" and keeps the stored id. Nothing is lost or duplicated; this
  needs two open saved roles for the same job, which `add_application_reminder` refuses.

## Still needs staging

Once `20261224220000_contacts` is on staging (`npm run promote`, with owner approval):

1. Add a contact, then add the same name again: the existing one is offered.
2. Link a contact to a saved role and an applied job; apply the saved role: one link, listed on
   the application.
3. Set a follow-up on the contact page; it shows on Reminders; Done there; the contact page and
   job page show none. Undo brings it back on all three.
4. Complete a follow-up from the job page: its Next action is unchanged.
5. Archive, unarchive, remove and Undo; the follow-up stays on Reminders while archived and is
   dismissed with the remove, back with the Undo.
6. Toast wording after each write, and the reload after writes and Undo.
7. `npm run test:db` (`DB_FILES=contacts`) after the migration ships to prod.
