# 9A audit: the recruiting area as of 2026-12-23

The inventory behind [opportunity-contract.md](opportunity-contract.md) (9A-01). Schemas were
read from a PGlite replay of every migration in `supabase/migrations/` plus
`scripts/db-local/base.sql`, not from summaries. Row counts and real-data shapes are open
questions: the SQL to answer them is at the end and in `.builder/progress.md`.

## 1. Tables

Every table has `user_id uuid not null default default_user_id()`, RLS on, and one `owner_all`
policy `user_id = (select auth.uid())` for `ALL` (except where noted). Writes go through
security-invoker functions that log a `public.actions` row. ★ = listed in `undoable_table()`.

| Table | What it holds | Key columns | Soft delete | Notes |
|---|---|---|---|---|
| `applications` ★ | A submitted application | `company`, `position`, `applied_date` (all NOT NULL), `status` (free text, NOT NULL), `resume_name`, `posting_url` (http(s), ≤2048), `job_description`, `reminder_id` → `reminders`, `source` ('import' or null), `import_id` | `deleted_at` | Created in the dashboard (`base.sql`). Triggers: `applications_status_name` (maps 'Applied'/'OA Stage'/… to the user's live name, inserts only), `applications_close_apply_reminders` (links and moves to-apply rows' files), `applications_carry_job_description`. GIN FTS index on `job_description`. |
| `application_reminders` ★ | "To apply": a saved job not yet applied | `company`, `position` (non-blank), `noted_date`, `application_id` → `applications` (set when applied), `posting_url`, `job_description`, `reminder_id` → `reminders` | `deleted_at` (Dismiss) | "Open" = no **live** linked application. The link is set without its own action (bookkeeping). |
| `application_statuses` ★ | The user's status list | `name` (≤40, unique live per user, any case), `key` (applied/oa/interview/offer/rejected or null), `position` | `deleted_at` | Seeded per user by `provision_user`. 'applied' can be renamed, not removed. Rename moves every live application with the old name (each logged). |
| `callbacks` ★ | One OA, interview or recruiter call | `company`, `kind` ('OA'/'Interview'/'Recruiter' in the UI; free text in SQL), `logical_date` (nullable), `outcome`, `score`, `debrief` (verbatim), `application_id` → `applications` (nullable) | `deleted_at` | `log_callback` links by `application_for(company)`: only when exactly one live application has that company. `callback_counts` view (security invoker) counts by kind. |
| `callback_updates` ★ | Threaded notes under a callback | `callback_id`, `parent_id`, `body` | `deleted_at` | |
| `application_resumes` ★ | Resume snapshots/PDFs per job | `application_id` XOR `reminder_id` (`one_parent`), `template_id`, `selection`, `tex`, `tex_hash`, `pdf_path`, `pdf_name` | `deleted_at`, `pdf_purged_at` | Moved from to-apply row to application on apply (logged, tool 'apply'). |
| `job_attachments` ★ | Files, notes, links per job | `application_id` XOR `reminder_id`, `kind` file/note/link, `label`, `body`, `url`, `file_*` | `deleted_at`, `file_purged_at` | Moved on apply like resumes. Notes on a job live here (no `notes` column on applications). |
| `resume_templates` ★ | Resume Base: LaTeX preamble/header, base selection, base text | `name`, `section_order`, `base_selection`, `line_fit` | `deleted_at` | |
| `resume_entries` ★ | Bullet Bank entries | `kind` experience/project/education, `title`, `org`, `tech`, `dates_text`, `tags` ⊂ {swe, aiml} | `deleted_at` | `tags` CHECK is SWE-specific. |
| `resume_bullets` ★ | Bullet Bank bullets | `entry_id`, `body`, `format` plain/latex, `tags` ⊂ {swe, aiml}, `source` | `deleted_at` | |
| `resume_skill_lines` ★ | Skill lines | `category`, `body`, `tags` ⊂ {swe, aiml} | `deleted_at` | |
| `prep_completions` | Preparation curriculum sessions done | PK (`user_id`, `curriculum_id`, `session`) | none (hard rows) | Not tied to any job. |
| `leetcode_log` ★ | LeetCode problems (SWE prep) | | `deleted_at` | Tech-only tracker; redo queue view. |
| `pending_inbox_updates` | Gmail scan proposals awaiting a tap | `application_id`, `company`, `role`, `proposed_status` ∈ ('Applied','OA Stage','Interview','Rejected'), `kind` | deleted on apply | `apply_inbox_update` updates or saves an application and, for OA/interview invites, logs a callback. |
| `watch_sources` (kind 'jobs') / `watch_items` | Job-board postings watched by cron | `config`, `data` | `closed_at` | `watch_items` is select-only to users. Not linked to applications. |
| `reminders` ★ | Generic reminders | | `deleted_at` | `applications.reminder_id` and `application_reminders.reminder_id` point here: the only "next action" today. |

There is **no** interviews table: interviews are `callbacks` with kind 'Interview'.
`/tabs/interviews` and `/tabs/recruiting` are redirects (`lib/legacyHref.ts`).

## 2. Lifecycle today

1. **Capture**: `add_job` / `add_application_reminder` (screens), `extension_save_to_apply`
   (Chrome), MCP `add_application` saves an *applied* row (checking off a matching open to-apply row) → `application_reminders` row R.
2. **Apply**: `apply_application_reminder(R)` or `extension_mark_applied` or a plain
   `save_application` that the `close_apply_reminders` trigger matches to open R rows (same
   company and position, or the only open one for that company unless it's an exact capture)
   → new `applications` row A, `R.application_id = A`, R's resumes and attachments move to A.
   **Two IDs**: R before, A after.
3. **Stages**: `update_application` sets `status` (free text from the user's list). History is
   only in `public.actions` (before/after rows), which Undo can mark undone.
4. **Callbacks**: separate rows, linked to A only by unique company match at insert.
5. **Closure**: a status ('Rejected', or a custom one). Dismissing R is a soft delete, not a
   closure. Deleting A is a soft delete; R becomes open again.

## 3. Screens and routes

| Route | Component | Reads | Writes |
|---|---|---|---|
| `/tabs/applications` | `components/ApplicationsScreen.tsx`, `NewJobSheet.tsx` | applications, open to-apply, statuses, attachment counts | `add_job`, `save_application`, `apply_application_reminder`, `dismiss_application_reminder`, `import_applications` |
| `/tabs/applications/[id]` | `components/resume/JobPage.tsx` (kind application) | application, resumes, attachments | `update_application`, `set_application_link`, `set_job_description`, attachments, resumes |
| `/tabs/applications/to-apply/[id]` | `JobPage` (kind reminder) | to-apply row | `update_application_reminder`, `set_reminder_job_description`, attachments, resumes |
| `/tabs/applications/[id]/resume`, `/to-apply/[id]/resume` | `ResumeBuilder` | templates, bank | `save_resume_snapshot`, `attach_resume_pdf` |
| `/tabs/applications/resume-bank` | `ResumeBank` | bank | bank writes |
| `/tabs/callbacks`, `/tabs/callbacks/[id]` | `CallbacksScreen.tsx`, thread page | callbacks, `callback_counts`, updates | `log_callback`, `update_callback`, `set_debrief`, `delete_callback`, update thread writes |
| `/tabs/resume`, `/bank`, `/files`, `/templates` | `components/resume/ResumeTab.tsx` etc. | resume tables | resume writes |
| `/settings/applications` | status list editor | `application_statuses` | `add/rename/remove/move_application_status` |
| `/settings/resumes` | resume settings | | purge, prompt |
| `/watch` (Jobs) | `components/watch/Jobs.tsx` | `watch_sources`, `watch_items` | sources |
| `/tabs/interviews`, `/tabs/recruiting` | redirects | | |

## 4. Integrations

- **Chrome extension** (`app/api/extension/{capture,to-apply,resume,undo}`, `lib/extension/**`):
  `extension_find_matches`, `extension_save_to_apply`, `extension_attach_to_apply`,
  `extension_mark_applied`, `extension_undo`, `attach_resume_pdf`. Token-authenticated, acts as
  the user.
- **MCP connector** (`lib/connector/recruiting.ts`: `add_application`,
  `update_application_status`, `log_callback`; `lib/connector/interview.ts`:
  `interview_day_sheet`, `add_callback_note`). Tool descriptions name 'OA Stage' and the SWE
  defaults.
- **Chat agent** (`lib/agent/tools.ts`): same shared writes; `statusOf()` maps words like "oa",
  "assessment" to the starting keys.
- **Gmail inbox scan** (`lib/scanInbox.ts`, `app/api/inbox/scan`, `InboxBanner.tsx`): proposes
  statuses by their *old* names; `application_status_name` maps them to the user's.
- **Imports**: `import_applications` (CSV, `lib/applicationsImport*.ts`), one-off scripts
  `scripts/import-applications.mts`, `import-callbacks.mts`, `import-resume.mts`.
- **Exports**: `lib/exports/applications.ts`, `lib/exports/callbacks.ts`; Download backup
  (`lib/backupTables.ts`).
- **Dashboard/stats**: `lib/homeStats.ts` (applications by status, `callback_counts` by kind),
  `lib/email/weekly.ts` (applied this week, by status, callbacks), `lib/eod.ts`,
  `lib/agent/readWeekStatus.ts`, `lib/push/runTick.ts` (reminders linked to applications).
- **Tracker catalog**: `lib/TRACKER_INFO.ts` (applications, callbacks, leetcode),
  onboarding intent "Career" → tabs applications, callbacks, leetcode
  (`lib/onboarding/INTENT_OPTIONS.ts`).

## 5. SWE-specific assumptions found

- `provision_user` seeded 'OA Stage' for every new account (changed for new accounts only by
  `20261223141800_neutral_status_seed`).
- `CALLBACK_KINDS = ["OA", "Interview", "Recruiter"]` (`lib/callbacksData.ts`); EOD label
  "Callbacks (OAs, interviews)"; `pending_inbox_updates.proposed_status` CHECK names 'OA Stage'.
- Bullet Bank `tags` CHECK ⊂ {swe, aiml}; `resume_entries.tech`; LaTeX-only resume builder.
- LeetCode, System Design, AI-assisted and Behavioral prep trackers are tech-interview prep.
- `components/ui.tsx` status dot colours are keyed by the old starting names.
- MCP tool descriptions list the SWE defaults.

## 6. Ownership and shared dependencies

Shared by every recruiting module, owned by 9A (changes go through the contract):
`applications`, `application_reminders`, `application_statuses`, `application_status_stages`,
`opportunities_v1`, `opportunity_id()`, `status_stage()`, `close_apply_reminders`,
`application_status_name`, `lib/opportunity/**`, `lib/applicationStatuses.ts`,
`lib/ownerLists.ts`, `lib/jobHref.ts`. Per-module ownership for 9B–9G is in the contract (§9).

## 7. Open questions on real data (run read-only, as the owner, on prod)

Each design choice is safe whichever way these come out; they size the work for 9B–9G.

```sql
-- Q1 custom statuses in use, and how many applications are on each status with no key
select s.name, s.key, s.deleted_at is not null as removed, count(a.id) as apps
from application_statuses s left join applications a
  on a.user_id = s.user_id and lower(a.status) = lower(s.name) and a.deleted_at is null
group by 1,2,3 order by apps desc;
-- Q2 applications whose status matches no list row (free text: stage null)
select status, count(*) from applications a where deleted_at is null
  and not exists (select 1 from application_statuses s where s.user_id = a.user_id and lower(s.name) = lower(a.status))
group by 1 order by 2 desc;
-- Q3 callbacks with no linked application, by kind
select kind, count(*) filter (where application_id is null) as unlinked, count(*) as total
from callbacks where deleted_at is null group by 1;
-- Q4 callbacks linked to a removed application
select count(*) from callbacks c join applications a on a.id = c.application_id
where c.deleted_at is null and a.deleted_at is not null;
-- Q5 applications that absorbed more than one to-apply row (opportunity merges)
select application_id, count(*) from application_reminders where application_id is not null
group by 1 having count(*) > 1;
-- Q6 to-apply rows linked to a removed application (open again)
select count(*) from application_reminders r join applications a on a.id = r.application_id
where r.deleted_at is null and a.deleted_at is not null;
-- Q7 users other than the owner with any recruiting rows
select count(distinct user_id) from applications where user_id <> '440421a2-aa8b-4990-875e-f1433dd8be01';
```
