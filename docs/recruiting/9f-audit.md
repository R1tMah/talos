# 9F-01 audit: people and reminders today

Read-only inventory before 9F adds contacts. Journals are excluded on purpose (private
writing, never mined for people). The contract that follows from it is
[contacts-contract.md](contacts-contract.md).

## 1. Where a person already shows up as free text

Nothing in TALOS today stores a professional contact as a record. People appear only inside
other text, and 9F reads none of it (no inference, no backfill, no extraction):

| Where | Column | What's there | 9F does |
|---|---|---|---|
| Callbacks | `callbacks.kind` ("Recruiter call", "Interview", …), `callbacks.debrief`, `callbacks.company` | A recruiter's name, if any, sits inside the user's debrief text. No contact column. | Nothing. A later screen may offer "add this person" by hand. |
| Callback updates | `callback_updates.body` | Thread notes; may name a recruiter. | Nothing. |
| Job notes and links | `job_attachments` kind `note` (`body`, `label`), kind `link` (`url`) | "Recruiter: Sam, sam@…" style notes; a LinkedIn link. | Nothing. |
| Interview events (9E, branch `9e-foundation`, not yet in prestaging) | `interview_events.contact_details` (≤2,000, free text) | Who to ask for, interviewer names. | Nothing. A contact is never derived from it; a later branch may let the user link one by hand. |
| Job description | `applications.job_description`, `application_reminders.job_description` | Sometimes a recruiter's name or email inside a pasted posting. | Nothing. |
| Resume headers / extension | resume header fields, extension capture | The user's **own** email/phone/links, not other people. | Not contacts; untouched. |
| Beta candidates | `beta_candidates.contact` | Owner-only beta tester tracking, not a job-search contact. | Untouched; not merged into contacts. |

## 2. Reminder surfaces and who reads `public.reminders`

| Surface | Reads | Filter | Effect of a contact follow-up (an ordinary reminder) |
|---|---|---|---|
| Reminders screen (`app/tabs/reminders`, `components/Reminders.tsx`, `useGeneralReminders`) | view `open_reminders` | not done, not dismissed, surfaced | Listed like any reminder; Done/Dismiss/Edit work. |
| Tabs banner / Home | `open_reminders`, `open_long_term_reminders` | same | Shown like any reminder. |
| Long-term reminders tab | `open_long_term_reminders` | `surface_date` set | Only if the follow-up is long-term (9F never sets `surface_date`). |
| Job next action (`useNextAction`, `nextActionApi`) | `reminders` by `applications.reminder_id` / `application_reminders.reminder_id` | open | Unaffected: a contact's reminder isn't pointed at by a job. |
| Weekly email (`lib/email/weekly.ts`) | `open_reminders`, `open_long_term_reminders` | open | Listed by its body like any reminder. No contact data added. |
| Push tick, overdue (`lib/push/runTick.ts`) | `reminders` overdue; then `applications` / `application_reminders` by `reminder_id` to pick a link | open, due before today | Sent like any overdue reminder; the link falls back to `/tabs` (no job points at it). |
| EOD card (`app/api/eod/route.ts`, `lib/agent/tools.ts` save) | `reminders` due today or overdue | open | Offered to tick like any reminder. |
| MCP connector (`lib/connector/reminders.ts`: `list_reminders`, `complete_reminder`, `add_reminder`; `undo_last`) | `open_reminders`; `complete_reminder()` | open | Listed and completable by body. The connector learns nothing about the contact. |
| Chat agent (`lib/agent/tools.ts` `add_reminder`, EOD save) | `add_reminder()`, `complete_reminder()` | — | Same. |
| Interview events (9E) | `interview_events.reminder_id` | — | Another linker of the same kind; independent. |
| Backup, demo reset, account deletion | every user-owned table | — | Contact tables added to the lists; deletion handles the `reminders` FK by retrying. |

## 3. What would break if a reminder row gained a new linker

Nothing, as long as the linker is a pointer **from** the new table **to** `reminders` (as
`applications.reminder_id` is) and `reminders` itself doesn't change:

- No reader of `reminders` joins outward to find its owner except the push tick's link lookup,
  which falls back to `/tabs` for an unknown owner.
- `complete_reminder` / `dismiss_reminder` / `update_reminder` / `undo_action` work on the
  reminder row alone. A contact's "next planned action" is derived as "its reminder while
  open", so completing it from anywhere (Reminders, EOD, MCP, chat) clears it without the
  contact row changing.
- Undo compares whole rows: because no 9F write touches `reminders` except through
  `add_reminder` / `dismiss_reminder` (each logs its own action), Undo stays exact.
- One reminder pointed at by two owners (a job and a contact) is never created by 9F: a
  follow-up always makes a new reminder.

9F therefore does **not** alter `public.reminders`, `add_reminder`, `update_reminder`,
`complete_reminder`, `dismiss_reminder` or `open_reminders`.

## 4. Open real-data questions (read-only SQL, not run against prod)

```sql
-- Reminders linked from jobs vs. standalone, open or not.
select
  count(*) filter (where exists (select 1 from public.applications a where a.reminder_id = r.id and a.deleted_at is null)) as from_applications,
  count(*) filter (where exists (select 1 from public.application_reminders x where x.reminder_id = r.id and x.deleted_at is null)) as from_to_apply,
  count(*) filter (where r.done_at is null and r.deleted_at is null) as open,
  count(*) as total
from public.reminders r;

-- Reminders with due dates, open and overdue.
select count(*) filter (where due_date is not null) as with_due,
       count(*) filter (where due_date is not null and done_at is null and deleted_at is null and due_date < current_date) as overdue_open
from public.reminders;

-- Any reminder pointed at by more than one job record (would make a shared linker ambiguous).
select reminder_id, count(*) from (
  select reminder_id from public.applications where reminder_id is not null and deleted_at is null
  union all
  select reminder_id from public.application_reminders where reminder_id is not null and deleted_at is null
) s group by reminder_id having count(*) > 1;

-- Free-text contact data that exists today (counts only; never read the text).
select
  (select count(*) from public.callbacks where deleted_at is null and kind ilike '%recruit%') as recruiter_callbacks,
  (select count(*) from public.job_attachments where deleted_at is null and kind = 'note'
     and (body ~* '[^\s@]+@[^\s@]+\.[a-z]{2,}' or body ilike '%recruiter%')) as notes_with_email_or_recruiter,
  (select count(*) from public.job_attachments where deleted_at is null and kind = 'link' and url ilike '%linkedin.com/in/%') as linkedin_profile_links;
```
