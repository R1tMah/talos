# Interviews & preparation contract (9E) — v1

**SQL** `supabase/migrations/20261224210000_interview_events_prep_log.sql`. **TypeScript**
`lib/interviews/`, `lib/prep/`, plus `lib/recruiting/{parseLoggedWrite,announceLoggedWrite,RecruitingLoad}.ts`.
**Checks** `scripts/check-interviews-prep.mjs` (PGlite, 33 checks), `tests/db/interviews_prep.sql`
(prod, after the migration ships; 30 checks, also pass on PGlite), `tests/unit/interviewsPrep.test.ts`.
**Inventory** [9e-audit.md](9e-audit.md).

Builds on the [opportunity contract](opportunity-contract.md) (§4 IDs, §5 metrics, §8 scoping).
Naming: that file's "9C Callbacks & interviews" + "9F Preparation" rows are this roadmap's **9E**;
its "9E Contacts" is the roadmap's 9F; its "9G Integrations & metrics" is roughly 9H.

A change to §§1–7 is a new contract version, made by its own branch, not in passing.

## 1. Model

**A callback is the record of an event** (recruiter screen, assessment, interview, follow-up),
whether it happened or is scheduled. Every existing reader keeps reading `callbacks` unchanged:
its rows, debriefs, threads (`callback_updates`), `callback_counts`, the inbox scan
(`apply_inbox_update` → `log_callback`), chat and MCP `log_callback`, `interview_day_sheet`,
`add_callback_note`, the export, the review packet, the weekly email. No column was added to
`callbacks` (Undo compares rows exactly) and no row was copied or rewritten.

New per-event data sits beside it:

| Table | What it is |
|---|---|
| `interview_events` | One row per callback (`unique (user_id, callback_id)`, removed rows included), made by the first event write that needs it. |
| `interview_event_changes` | Append-only history: `scheduled`, `rescheduled` (from → to), `canceled`, `completed`. |
| `prep_activity_types` | The user's own list of preparation activities. |
| `prep_entries` | One logged preparation activity. |

### `interview_events`

| Column | Rule |
|---|---|
| `callback_id` | The callback. **Immutable** (guard trigger, 23514). |
| `opportunity_id` | Contract §4 id or null (§4 below). Written as `opportunity_id(<record>)`, refused (`not_found`) when that's null. |
| `status` | `scheduled` \| `completed` \| `canceled` (§3). |
| `starts_at`, `time_zone` | Both or neither (`time_shape`). The instant, and the IANA zone it was entered in. Null: a date-only event, whose day is `callbacks.logical_date`. |
| `duration_minutes` | 1–1440 or null. End = start + duration. |
| `round_label` | Trimmed, ≤100 ("Round 2", "Final"). |
| `meeting_details`, `contact_details` | Free text, verbatim, ≤2,000 (location / link / dial-in; who). A contacts table is 9F's. |
| `prep_notes` | Verbatim, ≤20,000. |
| `reminder_id` | A `reminders` row of the caller's (§6). |
| `deleted_at` | Only Undo of the row's insert sets it; the next event write brings the same row back. |

**No "no-show" status**: who didn't show is ambiguous, and a canceled event is already not
counted as held; the change's `note` holds the detail. Adding a status is a new version.

### `interview_event_changes`

`event_id`, `callback_id`, `change`, `from_date`/`from_starts_at`/`from_time_zone`,
`to_date`/`to_starts_at`/`to_time_zone`, `note` (verbatim, ≤2,000), `created_at`, `deleted_at`.
**Nothing but `deleted_at` ever changes** (guard trigger, 23514, also for direct PostgREST updates).

Why a table and not the actions log: the actions log is the Undo mechanism (Undo marks actions
undone, it doesn't hide them, and History lists them); history is a plain record the user reads
and exports. Each change inserts one history row through a logged action, so **Undo of a
reschedule soft-deletes its history row** with the rest of the write: an undone reschedule
never happened and leaves no trace, a real one always does. Reads skip `deleted_at` rows.

### `prep_activity_types`

`name` (trimmed, ≤60, unique among live types in any case), `position`, `archived_at`.
Archived = hidden from the picker; its entries stay and still read its name. No removal function
(only Undo of an insert soft-deletes one).

### `prep_entries`

`logical_date`, `activity_type_id` (**by id**: a rename shows on past entries and never changes
which activity they were), `duration_minutes` (1–1440) and/or `quantity` (>0, ≤100,000) with an
optional `unit` (≤30, only with a quantity), `notes` (verbatim, ≤20,000), `resources` (verbatim,
links or text, ≤5,000), `opportunity_id` (optional, §4). Neither minutes nor amount is required:
an entry alone says "did this".

## 2. How old callbacks read

`eventsFrom` / `InterviewEvent` (TS) give every live callback as an event:

| Field | Old callback (no event row) | With an event row |
|---|---|---|
| `date` | `logical_date` (may be null for imports) | same |
| `startsAt`, `timeZone` | null (date-only) | the row's |
| `status` | `eventStatusOf`: **scheduled** if dated after the user's today, else **completed** (undated too). `statusSaved: false`. | the row's (`statusSaved: true`) |
| `stage` | `eventKindStage(kind)` | same |
| `opportunityId` | `opportunity_id(callbacks.application_id)` | §4 |
| debrief, score, outcome, thread | unchanged | unchanged |

SQL's `callback_default_status(date)` applies the same rule (using the caller's
`settings.timezone` day, else `current_date`) when an old callback gets its event row.

### Kinds

`kind` stays free text, stored as typed. No kind table: defaults come from code.

- `EVENT_KIND_DEFAULTS` = **Recruiter screen, Assessment, Interview, Follow-up**: the steps most
  hiring processes have, in plain words for any field (roadmap 9E-01).
- `eventKindChoices(used)` = defaults, then kinds the user has used (as written), so 'OA' stays
  offered to whoever uses it.
- `eventKindStage(kind)` by **exact name**, any case: Recruiter screen / Recruiter → `screen`;
  Assessment / **OA** → `assessment`; Interview → `interview`; Follow-up → `follow_up`; anything
  else → `null` (the user's own, counted as "other"). Never guessed from words.
- A user-defined kind list (like `application_statuses`) would be a new table, and seeding
  existing users would be a backfill in its own migration. Not done in v1.

## 3. Write functions (SQL)

All security invoker (RLS applies), each row change logged in `public.actions`, all returning
jsonb:

- `{ status: 'saved', row, action_id, action_ids, …extra }`. `action_ids` lists every action in
  the order written; `action_id` is the last (null, with `[]`, when nothing changed). Undo all:
  `undo_actions(reverse(action_ids), action_id)` (`announceLoggedWrite` does).
- `{ status: 'not_found' }`: no live callback / type / entry / opportunity the caller can see.
  Also the cross-user guard.
- `{ status: 'invalid', detail }`: `detail` is a sentence to show.
- `{ status: 'conflict', existing }` (activity type names only).

Every function takes a trailing `p_tool text default 'manual'`. Handles are **callback ids** for
events, so the same calls work on old callbacks.

| Function | Does | `row` (+ extra) | Actions, in order |
|---|---|---|---|
| `schedule_interview_event(p_company, p_kind, p_date, p_time?, p_time_zone?, p_duration_minutes?, p_round_label?, p_meeting_details?, p_contact_details?, p_prep_notes?, p_record_id?)` | New event. `p_time` null = date-only (zone ignored). With `p_record_id` (application or to-apply id) it's linked to that opportunity and `p_company` may be blank (the opportunity's organization); without it, `callbacks.application_id = application_for(company)`, as `log_callback`. | event (+ `callback`, `change`) | callback insert, event insert, history `scheduled` |
| `update_interview_event(p_callback_id, p_duration_minutes, p_round_label, p_meeting_details, p_contact_details, p_prep_notes)` | All five detail fields (blank/null clears). | event | 0–1 |
| `reschedule_interview_event(p_callback_id, p_date, p_time?, p_time_zone?, p_note?)` | New time for a scheduled event, or a canceled one being rebooked (→ scheduled). Completed: `invalid`. Same time and already scheduled: saved, no action. | event (+ `change`) | callback date (if the day changed), event, history `rescheduled`, reminder due date (if linked and open) |
| `set_interview_event_status(p_callback_id, p_status, p_note?)` | `canceled` or `completed`, from scheduled only. Completed → canceled and canceled → completed are `invalid` (what happened is never rewritten). Already that status: no action. Canceling removes (soft) the linked reminder if open. | event (+ `change`) | event, history, reminder removal (cancel) |
| `link_interview_event(p_callback_id, p_record_id)` | Link to that record's opportunity, or unlink (null). `callbacks.application_id` follows: the opportunity's application, or null when saved/unlinked. | event (+ `callback`) | event, callback (if application_id changed) |
| `set_interview_event_reminder(p_callback_id, p_body)` | `p_body` (verbatim): a reminder due on the event's day, or the open one's text/day updated. Null: removes (soft) the linked one and clears the link. No date: `invalid`. | event (+ `reminder`) | reminder insert/update/removal, event |
| `add_prep_activity_type(p_name)` | At the end of the list. | type | 1 |
| `rename_prep_activity_type(p_id, p_name)` | | type | 0–1 |
| `archive_prep_activity_type(p_id, p_archived default true)` | | type | 0–1 |
| `reorder_prep_activity_types(p_ids)` | `p_ids` = every live type (archived included), each once, else `invalid`. Positions 1..n. | null | one per moved row |
| `log_prep_entry(p_date, p_activity_type_id?, p_activity_name?, p_duration_minutes?, p_quantity?, p_unit?, p_notes?, p_resources?, p_record_id?)` | Exactly one of type id / name. A name finds a live type (any case; unarchived if archived) or makes one: how a suggestion becomes the user's own. | entry (+ `activity_type`) | type insert or unarchive (if any), entry insert |
| `update_prep_entry(p_id, p_date, p_activity_type_id, p_duration_minutes, p_quantity, p_unit, p_notes, p_resources, p_record_id, p_keep_link default false)` | Every field. `p_keep_link` keeps the stored opportunity as is (even one that no longer resolves). | entry | 0–1 |
| `remove_prep_entry(p_id)` | Soft delete. | entry | 1 |

**Time entry is converted in SQL**: `(p_date + p_time) at time zone p_time_zone`, so DST rules
are Postgres's, not the browser's. A time in the spring-forward gap moves forward an hour
(02:30 → 03:30 EDT); an ambiguous fall-back time reads as standard time. `p_time_zone` must be
an IANA name Postgres knows (`pg_timezone_names`); POSIX strings are refused. `callbacks.logical_date`
is always `p_date`, the event's local day.

**Read**: `interview_event_opportunities()` → `(callback_id, opportunity_id)` for every live
callback (the link rule, §4). Events, history, types and entries are read straight from their
tables (RLS).

Helper functions (`put_interview_event`, `add_interview_event_change`, `callback_default_status`,
`interview_time_problem`, `opportunity_application`, `prep_entry_problem`, `is_time_zone`,
`verbatim_or_null`) are executable by `authenticated` only because the writes run as the caller;
they are not an API. Screens and tools call the functions in the table.

## 4. Opportunities

- An event's opportunity = **the event row's `opportunity_id` when set and it resolves**, else
  `opportunity_id(callbacks.application_id)`; both read through `opportunity_id()` so merges
  resolve (`interview_event_opportunities()`). Null = not linked.
- A saved (not applied) opportunity can't be expressed by `callbacks.application_id`; the event
  row holds its id, and **applying keeps it** (same id, contract §4). Checked.
- `link_interview_event` keeps `callbacks.application_id` in step (application of the
  opportunity, or null), so readers of `callbacks` alone (the job page's current
  `useJobEvents`, `CallbackJob`, MCP) agree for applied jobs. A later `update_callback` that
  changes the company may re-link `application_id` by `application_for()` as today; the event
  row's link still wins.
- **Linking is always the user's choice**: no new auto-linking beyond `application_for()`'s
  unique company match on schedule without a record (today's `log_callback` behavior).
- Prep entries: optional `opportunity_id`, same write/read rules (no fallback).
- Filter events for a job with `eventsOfOpportunity(events, OpportunityV1.id)`.

## 5. Time zones

- Stored: the instant (`starts_at`) + the zone it was entered in (`time_zone`) + the local day
  (`callbacks.logical_date`). A date-only event has only the day.
- **Display** (`eventTimeDisplay(e, userZone)`, `userZone` = `settings.timezone`):
  `event` = as entered, "Mon, Mar 15, 10:00 EDT" (24-hour, like the app); `yours` = the same
  instant in the user's zone **only when its wall clock differs** ("15:00 GMT", or with the day
  when the day differs too). Date-only: "Mon, Mar 15", no conversion. `formatEventTime`,
  `formatEventDay`, `zonedParts` are the pieces.
- **Upcoming vs past** (`isUpcomingEvent(e, now, today)`): a timed event by instant through its
  end, never by date strings; a date-only event through its whole day against the user's
  `today`; undated is past. Status isn't considered.
- **Round order** (`orderRounds`): start instant, date-only at the start of its day (UTC
  midnight), undated last, ties by when logged. Canceled events keep their place.
- **History** (`eventHistoryLines`): each time in the zone it was set in ("Moved from Mon, Mar 15,
  10:00 EDT to Wed, Mar 17, 09:30 GMT"), oldest first, notes verbatim.
- The device's zone isn't used for any of this: pass `settings.timezone` (and its logical day
  for `today`, `logicalDateIn`). The schedule sheet should default its zone picker to
  `settings.timezone` (or `deviceTimezone()` when the user says they're elsewhere).

## 6. Reminder seam (for 9F)

- One optional reminder per event (`reminder_id`), an **ordinary date-only reminder due on the
  event's day** (`due_date = callbacks.logical_date`). `surface_date` stays null: long-term
  reminders are owner-only (`20261216160000`, restrictive RLS).
- It moves with a reschedule (while open), is removed (soft) on cancel, and Undo puts both back.
  Marking the event held leaves it (it may be a follow-up the user still wants).
- Push delivery stays today's: overdue reminders (due before today), in quiet-hour rules. **Timed
  delivery** ("an hour before") is 9F's: it can read `interview_events.starts_at` for any event
  whose `reminder_id` is set, without a schema change here.

## 7. Metrics (effort vs outcome, 9E-06)

`metricsForPeriod({ period, entries, events, opportunities, specialist })` (pure) and
`loadPeriodMetrics(period, modules)`; words from `effortWords` / `outcomeWords`. An explicit
period of logical days, both ends included. **Effort and outcomes are reported apart. No combined
number, ratio, rate, score, streak or target** (a unit test checks the result's keys).

| Metric | Kind | Definition |
|---|---|---|
| Entries | effort | `prep_entries` live, `logical_date` in the period |
| Minutes | effort | sum of those entries' `duration_minutes` |
| Per activity | effort | entries and minutes by type (current name) |
| Amounts | effort | summed `quantity` per `unit` as typed |
| LeetCode / System design mocks / AI-assisted mocks | effort, **separate** | `leetcode_log` rows; `notes` of kind `sysdesign` / `aiassisted`; live, `logical_date` in the period. **Only for modules the caller passes** (the ones the user has on). |
| Assessments / Interviews / Recruiter screens / Follow-ups / Other | outcome | events dated in the period with status **completed** (held), by `eventKindStage`; old callbacks count by their derived status |
| Canceled | outcome, separate | events dated in the period with status canceled. Never counted as held. |
| Offers now | outcome (state) | opportunities whose current stage is `offer`, or `closed` + `accepted` (contract §5: offers carry no date, so not period-bound) |

- A scheduled event whose time passed without being marked is **not** counted (not assumed to
  have happened); screens say "Time passed, not marked" (`eventStatusWord`).
- **Nothing logged** reports "Nothing logged" (`nothingLogged`), never "no effort"; with
  specialist counts but no general entries: "Preparation log: nothing logged" plus those lines.
- Contract §5's "Interviews = callbacks of kind 'Interview'" is refined here: canceled events are
  excluded and 'OA' reads as an assessment. `callback_counts` (and so the dashboard card, the
  Callbacks summary strip, the weekly email and MCP's "next interview") still count every live
  callback by kind, canceled included: **display seam for 9H**, which should switch them to these
  definitions. Nothing here changes those readers. (9H: Home's cards now count by these rules, see
  [home-metrics.md](home-metrics.md); the email, MCP and the strip without events still don't.)

## 8. TypeScript (`lib/interviews/`, `lib/prep/`)

Loaders return `RecruitingLoad<T>` = `{ status: 'ready', data } | { status: 'unavailable' } |
{ status: 'failed', reason }`. `unavailable` = the migration isn't on this database: hide the
feature, don't fail the screen (every local and prestaging database until the migration ships).

| Loader | Data |
|---|---|
| `loadInterviewEvents({ today? })` | `InterviewEvent[]`, dated newest first, undated last, each with its history |
| `loadPrepLog({ from?, to? })` | `{ types, entries }` (`PrepLog`) |
| `loadPeriodMetrics(period, modules, { today? })` | `PeriodMetrics` |

Writes return `LoggedWrite` (`parseLoggedWrite`) without a toast: `announceLoggedWrite(text, saved)`
shows "Saved: … · Undo" (multi-row writes undone as one), then reload.

- `interviewsApi`: `schedule`, `updateDetails`, `reschedule`, `cancel`, `markHeld`, `link`, `setReminder`.
- `prepApi`: `addType`, `renameType`, `archiveType`, `reorderTypes`, `log({ id } | { name }, …)`, `update(…, link: 'keep' | id | null)`, `remove`.

Pure helpers: `eventsFrom`, `eventsOfOpportunity`, `eventStatusOf`, `eventStatusWord`,
`eventKindStage`, `eventKindChoices`, `EVENT_KIND_DEFAULTS`, `eventTimeDisplay`,
`formatEventTime`, `formatEventDay`, `zonedParts`, `isUpcomingEvent`, `orderRounds`,
`eventHistoryLines`, `prepLogFrom`, `activityTypeChoices` (the user's live types, or with no
list at all the suggestions **Interview practice, Role research, Portfolio work, Skill practice**
by name), `PREP_ACTIVITY_SUGGESTIONS`, `metricsForPeriod`, `effortWords`, `outcomeWords`, `fmtMinutes`.

Undo toasts describe rows neutrally (`lib/actionText.ts`): "event details", "event reschedule",
"event cancellation", "preparation activity "<name>"", "preparation entry, <day>". No meeting,
contact or note text.

## 9. Specialist trackers

`leetcode_log`, `notes` (`sysdesign`, `aiassisted`), `mock_sessions` and `prep_completions` are not
read, written or migrated by 9E's SQL. They keep their screens, deep links, chat/MCP tools and
exports. They are **read alongside** the general log only in `loadPeriodMetrics` (counts, shown
separately, only when the module is on). Whether a module is on is `9e-specialist-modules`'s
call; pass its answer as `modules`.

## 10. Privacy and scoping

- Every row has `user_id`, `owner_all` RLS, soft delete, no DELETE grant; writes are security
  invoker. Insert triggers refuse an event on another user's callback, reminder or opportunity,
  a history row on another user's event, and an entry of another user's type (foreign keys alone
  skip RLS).
- No chat tool, MCP tool, review packet, weekly email or AI path reads the new tables; nothing in
  9E reads journals or seasons (a unit test checks `lib/interviews` and `lib/prep`). Everything
  here works with AI off.
- Download backup includes the four tables; account deletion and the demo reset delete them.
- Errors name tables and functions only, never user text.

## 11. Module ownership (wave 2)

| Builder | Owns | Must not change |
|---|---|---|
| **`9e-interviews`** | Callbacks screens (`components/CallbacksScreen.tsx`, `app/tabs/callbacks/**`): neutral kind display and picker (`eventKindChoices`), time + zone, status words, round order, history lines; schedule / reschedule / cancel / mark held / reminder sheets (`interviewsApi`); link an event to an opportunity (user-chosen); an **Interviews & events** section on the job page (one line in `components/resume/JobPage.tsx`, its own component, `eventsOfOpportunity`). May replace `lib/recruiting/useJobEvents.ts`'s read with `loadInterviewEvents`. | `callbacks` columns, the callback write functions, `callback_counts`, deep links `/tabs/callbacks`, `/tabs/callbacks/[id]` |
| **`9e-prep`** | The preparation log screen and its dashboard card, activity-type settings (add, rename, archive, reorder: `prepApi`), a prep link on the job page (one line in `JobPage.tsx`), the effort/outcome summary on those screens (`loadPeriodMetrics`, `effortWords`, `outcomeWords`) | the specialist trackers' tables and screens |
| Both | New files under their own folders and new pure helpers in `lib/interviews/` / `lib/prep/` (one export per file); a new migration with **new** functions or tables if a screen needs one | this migration, the four tables' columns, the guard triggers, metric definitions (§7), `undoable_table()` except copy-and-add |

`JobPage.tsx` gets one line from each builder: merge order decides placement; neither rewrites
the other's line. Shared files (`lib/database.types.ts`, `lib/backupTables.ts`,
`scripts/demo/ownedTables.mjs`, `lib/aboutTechnical.ts`, `lib/actionText.ts`) are edited
minimally and merged in order.

Not in 9E: contacts table, reminder timing, dashboard/weekly-email metric display (9H), MCP/chat
tool wording, gating SWE modules in navigation (`9e-specialist-modules`).

## 12. Rollout

**Risk categories** (CLAUDE.md): new tables and functions, plus the routine `undoable_table()`
redefinition (**category 1**, copied from `20261223170000_document_library.sql`, plus the four
tables). No RLS change on existing tables, no backfill (no seed of kinds or activity types for
anyone), no cron, no provisioning change, no constraint/drop/rename on existing objects, no owner
gate. The new functions write existing `callbacks` and `reminders` columns only on a user's
explicit action, logged like `update_callback` / `update_reminder`. Prod's current code is
unaffected: nothing existing reads the new objects.

**Order**: after `20261223170000` (and `ai-off-setting`'s `20261224100000`, which it doesn't
touch). `20261224211000` (reserved) is unused. It must reach **staging before wave 2's screens
can be tried there**.

**Rollback** (fix-forward): re-create `undoable_table()` without the four tables only after no
code writes them; drop the functions; leave the tables (soft-delete only; they hold user records).

**Exports**: Preparation (`lib/exports/prep.ts`); the Callbacks export carries each event's time,
round, status, where, who, prep notes and history (blank before the migration).

**Not done (follow-ups)**: switching `callback_counts` readers to §7 (9H); a user-defined kind list.
