# 9E audit: callbacks, interviews and preparation (from the code, 2026-12-24)

Read from `prestaging` at `61f0236`. Companion to [9a-audit.md](9a-audit.md). The model that
builds on this is [interviews-prep-contract.md](interviews-prep-contract.md).

Legend: **Owner** = owner-only (`lib/ownerOnlyTabs.ts` or `is_owner()`); **AI** = a model call
is involved; **SWE** = a software-engineering word or assumption on that surface.

## 1. Callbacks (events)

### Data

| Object | What it is | Notes |
|---|---|---|
| `callbacks` | One row per OA / interview / recruiter call: `logical_date date null`, `company text not null`, `application_id uuid null`, `kind text not null` (free text in SQL), `score`, `outcome` (free text), `debrief` (verbatim), `deleted_at`, `user_id` | No time of day, no time zone, no status, no link to a saved (not applied) opportunity. `logical_date` is null for some imported rows. In `undoable_table()`; `undo_action` compares whole rows, so no new column may be added (contract §8). |
| `callback_updates` | A comment thread under a callback (`parent_id` replies), verbatim bodies | Created with an `is_owner()` policy (20261113110000); `20261211100000_user_ownership` turned it into `user_id = auth.uid()`, so every user has threads now. |
| `callback_counts` (view, security invoker) | `kind, count(*)` over live callbacks | Counts every live callback whatever happened to it: no notion of canceled. |
| `application_for(company)` | The single live application whose company matches (case-insensitive), else null | The only auto-link. Runs on `log_callback`, and on `update_callback` when the company changes. |
| `log_callback(date, company, kind, score, outcome, debrief, tool)` | Insert + action; returns `has_application` | Used by the screen, chat, MCP and the inbox scan. |
| `update_callback(id, date, company, kind, score, outcome, tool)` | Details (not the debrief) | Re-links only when the company changed. |
| `set_debrief(id, text, tool)` | Debrief byte for byte; unchanged = no action | |
| `delete_callback(id, tool)` | Soft delete | |
| `add/edit/delete_callback_update` | Thread writes, logged | |
| `apply_inbox_update(id)` (latest: `20261208180000`) | Applies a pending inbox proposal; for `oa_invite` / `interview_invite` it calls `log_callback(email_date, …, 'OA' \| 'Interview', …, 'inbox')` | **AI** (the scan classifies email with a model; applying is plain SQL). **SWE**: writes kind 'OA'. The date is the *email's* date, not the event's. |

### Code

| Surface | What it does | Owner | AI | SWE words |
|---|---|---|---|---|
| `lib/callbacksData.ts` | `CALLBACK_KINDS = ["OA","Interview","Recruiter"]`; `useCallbacks` (rows + `callback_counts` + thread summaries), `useCallbackThread`, `useCallbackRow`, `callbacksApi` (`announceWrite` per write) | no | no | "OA" |
| `components/CallbacksScreen.tsx` | List (date, company, type + score, outcome), summary strip "Interviews", "OAs", then other kinds; Add sheet defaults to kind Interview | no | no | "OAs", "Score e.g. 508/600" |
| `app/tabs/callbacks/fields.ts` | Fields: Company, Type (select of `CALLBACK_KINDS`), Date, Score, Outcome | no | no | "Score", "508/600" |
| `app/tabs/callbacks/[id]/page.tsx` | One callback as a thread: post + debrief (full-screen editor) + replies; Details sheet edits fields | no | no | — |
| `app/tabs/callbacks/layout.tsx` | Title "Callbacks · TALOS" | no | no | "Callbacks" |
| `components/resume/CallbackJob.tsx` | Reads `callbacks.application_id`, shows the application's description/resume/attachments | no | no | "resume" |
| `lib/recruiting/useJobEvents.ts` | Job page: callbacks where `application_id` = the application | no | no | — (a saved opportunity shows none: `application_id` can't hold a to-apply id) |
| `lib/connector/interview.ts` | MCP `interview_day_sheet` (next interview = kind 'Interview' with `logical_date >= today`), `add_callback_note` (kind enum OA/Interview/Recruiter) | no | MCP client is a model, the tool itself isn't | "OA", "interview", mock notes by kind |
| `lib/connector/recruiting.ts` | MCP `log_callback` through `saveCallback` | no | (client) | "OA stage" in descriptions |
| `lib/agent/tools.ts` | Chat `log_callback` tool (kind enum, "OA = online assessment (CodeSignal, HackerRank)"), `saveCallback` shared with MCP | no | **AI** (chat parses the message) | "OA", "CodeSignal", "HackerRank" |
| `lib/agent/scope.ts`, `lib/agent/archive.ts` | Callbacks tab chip and archive scoping for chat | no | AI | — |
| `lib/exports/callbacks.ts` | Export: Date, Company, Type, Outcome, Score, Debrief | no | no | "Score" |
| `lib/reviewPacket.ts` | Five latest callbacks with debriefs verbatim, in the review packet (copied by the user into a chat) | no | sent to a model by the user | — |
| `scripts/import-callbacks.mts` | One-time import from the owner's note; unknown dates stay null | owner's data | no | "Codesignal", "OA" |

## 2. Preparation

| Surface | What it is | Owner | AI | SWE |
|---|---|---|---|---|
| `leetcode_log` (+ `leetcode_counts`, `lc_catalog`, redo queue) | One attempt per row: `logical_date`, title, difficulty, minutes, result, notes, redo | no | chat/MCP `log_leetcode` parse | **all** |
| `notes` kind `sysdesign` | System Design Mock summaries (pasted in) | no | no | **yes** |
| `notes` kind `aiassisted` | AI-Assisted Mock summaries | no | no | **yes** |
| `mock_sessions` / `mock_questions` / `mock_answers` / `mock_settings`, `lib/mock/**`, `app/api/mock/{start,grade}` | Behavioral Mocks: a model writes questions and grades answers, with a timer "Yap Penalty" | **Owner** (403 in routes; `mock_sessions_owner_only` insert trigger; tab always archived for others) | **AI** | "behavioral", rubric/score words |
| `prep_completions` | System Design Prep curriculum sessions marked done (PK `user_id, curriculum_id, session`, hard rows) | The `is_owner()` policy from `20261025150000` became `user_id = auth.uid()` in `20261211100000` (only `custom_tools` kept `is_owner()`): **per-user, not owner-only, in SQL today**. Nothing in the app writes it any more. | no | **yes** |
| Watch `prep` source + `sunday-sysdesign-mock` cron | Retired in `20261107010000_learning.sql`: the source rows deleted and the cron unscheduled. The `'prep'` kind stays allowed so old backups restore. | — | — | — |
| Learning (`curriculums`, …) | Replaced the prep curriculum | **Owner** | **AI** | — |

No general preparation log exists: nothing a non-engineer can log practice in.

## 3. Summaries, reminders, time

| Surface | Reads | Notes |
|---|---|---|
| `lib/homeStats.ts` | `callback_counts` per kind, `leetcode_counts`, note counts incl. `sysdesign`/`aiassisted` | Dashboard cards. Canceled events would count. |
| `lib/email/weekly.ts` | LeetCode count this week; callbacks with `logical_date` in the week (company: kind (date)) | Weekly email; "LeetCode: 0 this week" line is **SWE**. |
| `lib/eod.ts` | EOD questions: "Any LeetCode today?…", "Any OAs, interviews or recruiter calls today?" | Chat interview (**AI**). **SWE** words. |
| `reminders` | `due_date date`, `surface_date date` (show from), `done_at`, `deleted_at`, verbatim `body` | **Date-only**: no time of day. Push tick announces overdue (due before today) reminders in `settings.timezone`. |
| `settings.timezone` | IANA zone, set from the device at onboarding (`OnboardingFlow`, `deviceTimezone()`) | Server and SQL logical day (4 AM rule, `logicalDateIn`). The browser uses the device clock (`logicalToday`). |
| `lib/date.ts` | `logicalToday`, `logicalDateIn(tz)`, `clockIn(tz)`, `fmtDay`, … | No helper formats an instant in a named zone, and none converts local time + zone to an instant. |
| `lib/deviceTimezone.ts` | Device IANA zone | |

## 4. What this means for 9E

- A callback is already "an event that happened": keep it as the record (debriefs, threads,
  counts, inbox, MCP, chat, export all read it) and add per-event data beside it.
- There is nowhere to put a time, a zone, a status, a reschedule or a saved-opportunity link
  without a new table (contract §8).
- `callback_counts`, the dashboard, the weekly email and MCP's "next interview" will count a
  canceled event as long as they read `callbacks` alone. Changing them is display work (9H) and
  is listed as a seam in the contract.
- Every SWE word above stays where it is for the owner's configuration; default screens built in
  wave 2 use the neutral kinds and the general prep log.

## 5. Open real-data questions (read-only SQL, not run here)

Run against prod (read-only) before wave 2 relies on a default:

```sql
-- Kinds in use, per user (are there kinds beyond OA / Interview / Recruiter?)
select user_id, kind, count(*) from public.callbacks where deleted_at is null group by 1, 2 order by 1, 3 desc;

-- Callbacks not linked to an application
select user_id, count(*) filter (where application_id is null) as unlinked, count(*) as total
from public.callbacks where deleted_at is null group by 1;

-- Callbacks with no date
select user_id, count(*) from public.callbacks where deleted_at is null and logical_date is null group by 1;

-- Callbacks dated in the future (would read as "scheduled" in the new model)
select user_id, count(*) from public.callbacks
where deleted_at is null and logical_date > (now() at time zone 'America/New_York')::date group by 1;

-- Callbacks logged by the inbox scan (date = the email's date, not the event's)
select a.tool, count(*) from public.actions a
where a.table_name = 'callbacks' and a.before is null group by 1;

-- Preparation history sizes
select 'prep_completions' t, user_id, count(*) from public.prep_completions group by 2
union all select 'leetcode_log', user_id, count(*) from public.leetcode_log where deleted_at is null group by 2
union all select 'notes:' || kind, user_id, count(*) from public.notes
  where deleted_at is null and kind in ('sysdesign', 'aiassisted') group by kind, user_id
union all select 'mock_sessions', user_id, count(*) from public.mock_sessions where deleted_at is null group by 2;
```
