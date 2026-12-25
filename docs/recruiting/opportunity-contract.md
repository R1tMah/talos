# Recruiting opportunity contract — v1

**Version** `v1` (`lib/opportunity/OPPORTUNITY_CONTRACT_VERSION.ts`). **SQL**
`20261223141700_opportunity_foundation.sql` (view `opportunities_v1`, `opportunity_id()`,
`status_stage()`, `set_application_status_stage()`, table `application_status_stages`) and
`20261223141800_neutral_status_seed.sql` (new accounts' statuses). **TypeScript**
`lib/opportunity/`. **Inventory** [9a-audit.md](9a-audit.md).

9B–9G build on this. A change to anything in §§1–8 is a new contract version, made by its own
branch, not by a feature builder in passing.

## 1. Current → v1 model

An **opportunity** is a job someone is pursuing, from the moment they save it to the moment it
closes. v1 adds no table for it: it is read over the records that already exist.

| v1 field | Type | Required to save | Comes from (applied) | Comes from (saved, not applied) |
|---|---|---|---|---|
| `id` | uuid | — (assigned) | earliest `application_reminders.id` linked to the application, else `applications.id` | `application_reminders.id` |
| `organization` | text | **yes** | `applications.company` | `application_reminders.company` |
| `role` | text | **yes** (legacy NOT NULL) | `applications.position` | `application_reminders.position` |
| `link` | text, http(s) ≤2048 | no | `applications.posting_url` ?? to-apply's | `posting_url` |
| `description` | text | no | `applications.job_description` ?? to-apply's | `job_description` |
| `location` | text | no | *not stored in v1 → null* | *null* |
| `employmentType` | text | no | *not stored in v1 → null* | *null* |
| `capturedOn` | date | defaults to today | to-apply `noted_date` ?? `applied_date` | `noted_date` |
| `appliedOn` | date | when applied | `applications.applied_date` | null |
| `statusLabel` | text | when applied | `applications.status`, verbatim | null |
| `stage` | §3 enum or null | — (derived) | `status_stage(status)` | `'saved'` |
| `closureReason` | §3 enum or null | — (derived) | `status_stage(status)` | null |
| notes | — | no | `job_attachments` kind `note` (by `application_id`) | `job_attachments` (by `reminder_id`) |
| next action | uuid | no | `applications.reminder_id` ?? to-apply's → `reminders` | `reminder_id` |
| `applicationId`, `toApplyId` | uuid | — | the two records behind it | |

`applications.resume_name` is not in v1: since 2026-12-23 the app no longer collects or shows it, and updates pass its old value back unchanged.

Related records and how they reach an opportunity:

| Record | Table today | Reaches the opportunity by | v1 rule |
|---|---|---|---|
| Stage history | `public.actions` rows on `applications` whose `before.status <> after.status`, `undone_at is null` | `row_id` = application id → `opportunity_id(row_id)` | Read-only history; current stage is never computed from it. |
| Callbacks (recruiter calls, assessments, interviews) | `callbacks` | `application_id` → `opportunity_id(application_id)`; null = unlinked | Never auto-linked beyond `application_for()`'s unique company match. |
| Interview events | `callbacks` kind 'Interview' | as callbacks | No separate table in v1. |
| Document versions | `application_resumes`, `job_attachments` | `application_id` XOR `reminder_id` → `opportunity_id(either)` | Keep the XOR pattern; apply moves them (existing trigger). |
| Preparation sessions | `prep_completions`, `leetcode_log` | not linked | Optional per §6; new links store an opportunity id. |
| Reminders | `reminders` via `applications.reminder_id` / `application_reminders.reminder_id` | the owning record | |
| Contacts | none | — | New table (9E) stores `opportunity_id`. |

## 2. Status mapping

A status is the user's own word, stored as typed in `applications.status`. Its **stage** is
looked up, never guessed from its words:

1. the user's choice in `application_status_stages` (by status id, so it survives renames), else
2. the starting status's key, else
3. none (`null`): custom statuses until classified, and free text no list row has.

| Status (owner today) | Key | Stage | Closure reason |
|---|---|---|---|
| Applied (or its rename) | `applied` | applied | — |
| OA Stage (or its rename) | `oa` | assessment | — |
| Interview (or its rename) | `interview` | interview | — |
| Offer (or its rename) | `offer` | offer | — |
| Rejected (or its rename) | `rejected` | closed | rejected |
| Any custom status | null | null until the user picks one | the picked one |
| Free text on an application with no list row | — | null | — |
| Removed status | as its key/choice | kept for the applications still on it | |

New accounts (`20261223141800`) start with: Applied, **Assessment** (key `oa`), Interview, Offer,
Rejected, Withdrawn (closed/withdrawn), No response (closed/no_response), Accepted
(closed/accepted). Existing accounts' lists are not touched. Writes that name the old starting
statuses ('OA Stage' from the inbox, chat, the extension) land on the key's current name, so
they keep working for both.

## 3. Stage semantics

`OpportunityStage = saved | applied | assessment | interview | offer | closed`

- **saved** — captured, not applied (an open to-apply row). Only to-apply rows are saved.
- **applied** — a submitted application.
- **assessment** — a test, assignment, portfolio review or other screening step. Optional:
  nothing requires passing through it.
- **interview** — any conversation-stage step (phone, panel, onsite).
- **offer** — an offer is open.
- **closed** — done. `closureReason ∈ rejected | withdrawn | accepted | no_response`, or null
  for a custom closed status the user gave no reason.

Rules:
- Stages are **not a sequence**. Any stage may follow any other; nothing validates order.
- **Current stage** is the application's current status's stage. It is distinct from history
  (§1) and never recomputed from history.
- `stage = null` means "unclassified", not "applied". Screens show the user's label; metrics
  put it in its own "unclassified" bucket.
- A soft-deleted application or dismissed to-apply row is **removed**, not closed. It is not an
  opportunity (not in `opportunities_v1`), and never counts as withdrawn.
- A user-defined status's stage changes only by the user (`set_application_status_stage`,
  logged, undoable). No migration, import or AI reclassifies one.

## 4. IDs

- An opportunity's ID is the **ID of the record that first captured it**: the to-apply row's
  ID if it began as one, else the application's. It survives applying, every status change,
  closure, and Undo of the apply (which makes it saved again under the same ID).
- `opportunity_id(any application or to-apply id)` returns it, or null for an ID the caller
  can't see (another user's, or none). TS: `opportunityIdOf(id, rows)`.
- When one application absorbed several to-apply rows (the trigger closes every matching open
  row), the opportunity's ID is the earliest of them; the others resolve to it.
- When an application is removed and the company applied to again, the to-apply row re-links
  to the new application: the live opportunity keeps the ID.
- **New tables reference opportunities by `opportunity_id uuid not null`**, with no foreign key
  (the ID is a to-apply or application ID). Write it as `opportunity_id(<record id>)` at insert,
  refuse the write when that is null (that check is also the cross-user guard), and read back
  through `opportunity_id(stored)` so merges resolve. Index `(user_id, opportunity_id)`.
- Deep links stay on today's routes, derived from the opportunity
  (`lib/opportunity/opportunityHref.ts`): `/tabs/applications/<applicationId>` once applied,
  else `/tabs/applications/to-apply/<toApplyId>`. Old links (`/tabs/applications/[id]`,
  `/tabs/applications/to-apply/[id]`, `/tabs/callbacks/[id]`, `/tabs/recruiting?tab=…`,
  `/tabs/interviews?tab=…`) are unchanged. A new opportunity page, if a builder adds one,
  takes the opportunity ID and accepts either legacy ID through `opportunity_id()`.

## 5. Metrics: inputs vs outcomes

Inputs are what the user did; outcomes are what came back. They are reported separately, never
combined into a score, rate target or streak.

| Metric | Kind | Definition (over a date range, live rows only) |
|---|---|---|
| Opportunities saved | input | `application_reminders` with `noted_date` in range, `deleted_at is null` |
| Applications sent | input | `applications` with `applied_date` in range, `deleted_at is null` |
| Prep sessions | input | `prep_completions.done_at` in range (+ `leetcode_log` for the SWE configuration) |
| Callbacks | outcome | `callbacks` with `logical_date` in range, `deleted_at is null`, by kind |
| Interviews | outcome | callbacks of kind 'Interview' |
| Offers | outcome | applications whose current stage is `offer`, or closed with reason `accepted` |
| Closed, by reason | outcome | `opportunities_v1` with `stage = 'closed'` grouped by `closure_reason` (null = no reason given) |
| Pipeline now | state | `opportunities_v1` grouped by `stage` (null = unclassified) |

"Reached interview ever" needs history: count distinct applications with an interview callback
or an un-undone status action into an interview-stage status. Don't infer it from current stage.

## 6. Configurations

- **Default (profession-neutral)** — the §2 new-account statuses, to-apply and applications,
  callbacks with neutral kinds, attachments, reminders. No AI needed, no technical words.
- **SWE (the owner's, optional)** — 'OA Stage', LeetCode/System Design/AI-assisted/Behavioral
  prep, Bullet Bank `swe`/`aiml` tags, LaTeX resume builder, inbox scan, Copy as prompt. Kept
  exactly as it is; later builders gate tech-only surfaces behind the user's configuration
  rather than removing them.

## 7. Validation

- Save an opportunity: `organization` and `role` non-blank (trimmed). Everything else optional.
  `link` http(s), ≤2048. `capturedOn` defaults to today (user's day).
- Apply: `appliedOn` required (defaults to today); starting status is the user's `applied` key.
- Status: one of the user's statuses (the list writes enforce ≤40 chars, unique in any case);
  free text stays readable but new writes go through the list.
- Stage choice: stage ∈ §3 (not 'saved'); closure reason only with `closed`.
- Text the user wrote (debriefs, notes, labels) is stored verbatim.

## 8. User scoping and RLS

- Every new table: `user_id uuid not null default public.default_user_id() references
  auth.users(id)`, RLS on, `owner_all` policy `user_id = (select auth.uid())`, `user_id` first
  in every unique index, soft delete (`deleted_at`), writes through security-invoker functions
  that log `public.actions`, and an entry in a copied-and-extended `undoable_table()`.
- Views are `security_invoker = true`, so each table's own policy applies
  (`opportunities_v1` is).
- `opportunity_id()` and `status_stage()` are security invoker: another user's IDs resolve to
  null and their status choices are invisible.
- Don't add columns to existing undoable tables (`applications`, `application_reminders`,
  `application_statuses`, `callbacks`, …): `undo_action` compares rows exactly, so a new column
  breaks Undo of every action logged before it. Put new per-opportunity data in a new table
  keyed by `opportunity_id`.
- Cross-user denial is tested in `tests/db/opportunity_foundation.sql` and
  `scripts/check-opportunity-foundation.mjs`; each new table adds the same.

## 9. Module ownership

> **Letters (2026-12-24).** The development hub's phase letters are the ones to use. This table
> predates them: its 9C (callbacks and interviews) and 9F (preparation) are the hub's 9E, its 9D
> (documents) is the hub's 9C and 9D, its 9E (contacts) is the hub's 9F, and its 9G covers the
> hub's 9G and 9H. The hub's 9I is migration and QA.

| Builder | Owns | Must not change |
|---|---|---|
| **9A** (this) | §§1–8, `opportunities_v1`, `opportunity_id()`, `status_stage()`, `application_status_stages`, `lib/opportunity/**`, status seed, `docs/recruiting/` | — |
| **9B** Capture & pipeline | Applications/To apply screens, `NewJobSheet`, JobPage details, a per-status stage picker in Settings > Applications (calls `set_application_status_stage`), storage for `location`/`employmentType` (new table by `opportunity_id`) | IDs, status mapping |
| **9C** Callbacks & interviews | Callbacks screens, neutral callback kinds (user-defined, like statuses), linking an unlinked callback to an opportunity (user-chosen) | `callbacks` columns (new data → new table) |
| **9D** Documents | Resume Base, Bullet Bank, files: neutral templates, non-SWE tags (expand the `tags` CHECK in its own migration) | the XOR parent pattern, apply moves |
| **9E** Contacts & follow-ups | Contacts table by `opportunity_id`, reminders as next actions | auto-outreach (never) |
| **9F** Preparation | Prep sessions linked optionally by `opportunity_id`; SWE prep trackers behind configuration | prep as a score |
| **9G** Integrations & metrics | MCP tool wording, Chrome extension, inbox scan, exports, dashboard/weekly email using §5 | metric definitions (change = contract version) |

Shared files touched by more than one builder (coordinate, merge in order): `lib/database.types.ts`,
`lib/backupTables.ts`, `scripts/demo/ownedTables.mjs`, `lib/aboutTechnical.ts`,
`undoable_table()` (each migration copies the *latest* definition), `provision_user` (category 5,
its own migration).

## 10. Touched in 9A

- `supabase/migrations/20261223141700_opportunity_foundation.sql`,
  `20261223141800_neutral_status_seed.sql`
- `scripts/check-opportunity-foundation.mjs`, `tests/db/opportunity_foundation.sql`
- `lib/opportunity/{OpportunityV1,OPPORTUNITY_CONTRACT_VERSION,statusStage,opportunityIdOf,opportunitiesFrom,opportunityHref}.ts`,
  `tests/unit/opportunityAdapter.test.ts`
- `lib/database.types.ts`, `lib/backupTables.ts`, `lib/aboutTechnical.ts`,
  `scripts/demo/ownedTables.mjs` (also adds the missing `season_journals`),
  `scripts/check-user-isolation.mjs` (new-account list counts)
- No screen changed.

## 11. Migration and rollback

**Risk categories.** `…141700`: new table, view and functions (safe) + `undoable_table()`
redefinition (category 1, the routine copy-and-add). `…141800`: category 5 (rewrites
`provision_user`; only the status seed for new accounts differs, diff it against
`20261214220000_archivable_weight_nutrition.sql`). No RLS change on existing tables, no backfill,
no constraint, drop or rename on existing tables, no cron change. Prod's current code is
unaffected by either: it never reads the new objects, and new accounts' status names are data.

**Order.** `…141700` before `…141800` (the seed inserts into `application_status_stages`).
`…141800` can be held back on its own.

**Rollback** (fix-forward migrations, never edits):
- `…141800`: re-create `provision_user` from `20261214220000_archivable_weight_nutrition.sql`.
  Accounts created meanwhile keep their neutral list (their data; rename or leave).
- `…141700`: re-create `undoable_table()` without `application_status_stages` only after no
  code calls `set_application_status_stage`; then `drop view opportunities_v1`, drop the three
  functions; leave the table (soft-delete only; it holds user choices).

## 12. Tests

- `scripts/check-opportunity-foundation.mjs` (PGlite, 21 checks): an account made before the
  migrations keeps every status and application; Undo of a pre-migration status action works;
  to-apply → applied keeps the ID; renamed/custom/free-text statuses; closure reasons; Undo of a
  stage choice; same ID through capture → stages → closure → Undo of apply; cross-user denial
  (view, `opportunity_id`, stage writes, direct insert/update); fresh neutral account end to end.
- `tests/db/opportunity_foundation.sql` (17 checks, prod after the migrations are applied).
- `tests/unit/opportunityAdapter.test.ts` (24 tests): the TS mirror of the same rules.
