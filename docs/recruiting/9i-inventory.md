# 9I-01: Phase 9 migration and route inventory

Every schema change and shared surface Phase 9 (9A–9H) touched, how prod's code copes with each,
and how to back out. Written 2026-12-25 from the migration files, `git log` and `git diff` against
`50298ff^1`, the tree just before 9A merged. Measured where possible; anything not checked says so.

The before/after data check is `scripts/snapshot-counts.mjs` (§6).

## 0. Where things are

On 2026-12-25 after `git fetch`, `origin/main`, `origin/staging` and `origin/prestaging` were
all at `6e5bbe3`, and `git diff --name-only origin/main origin/staging -- supabase/migrations` was
empty. So git says every migration below is in the code prod runs. `npm run ship` pushes `main`
only after its `db push` to prod succeeds, so prod's database should have all eleven.

**The owner should confirm this.** NOW.md and the 9I brief (both written earlier the same day)
still say only 9A–9C are on prod and 9D–9H are staging-only. Run `npx supabase migration list`
from the main checkout (linked to prod, read-only) and check that the newest applied migration
is `20261225180100`. If the list stops earlier, `main` moved ahead of prod's database. Then prod
is running code that expects tables it doesn't have, and the "prod's code" column below reads
the wrong way round.

## 1. Migrations

Risk categories are CLAUDE.md's: 1 shared function · 2 RLS · 3 pg_cron tick · 4 backfill ·
5 sign-up provisioning · 6 constraints/drops/renames · 7 owner gates. **Additive** means only
new tables, new functions, or nullable columns that only new code uses.

None of them is a cron tick (3) or an owner gate (7). Only `20261225180100` updates existing
rows (4). None drops, renames, or alters a column type.

| Migration | Phase | What it does | Risk | Prod's old code on it | Back out |
|---|---|---|---|---|---|
| `20261223141700_opportunity_foundation` | 9A | New `application_status_stages`, `status_stage()`, `set_application_status_stage()`, `opportunity_id()`, view `opportunities_v1`. Redefines `undoable_table()` to add the new table. | 1 (`undoable_table`, list only grows) | Works: nothing it reads changed shape. A stage is a side table, deliberately not a column on `application_statuses`, so older Undo rows still compare | Code revert. The table and view can stay unused. A forward migration could drop the view, never the table (soft delete only) |
| `20261223141800_neutral_status_seed` | 9A | Redefines `provision_user`: new accounts get Applied / Assessment (key `oa`) / Interview / Offer / Rejected / Withdrawn / No response / Accepted, with closure stages. `v_new` guard: existing accounts untouched | 5 | Works. A write of "OA Stage" lands on key `oa`, renamed "Assessment" for new accounts only | Forward migration restoring `20261214220000_archivable_weight_nutrition`'s `provision_user`. Accounts made in between keep their neutral list |
| `20261223150000_opportunity_details` | 9B | New `opportunity_details` (location, employment type by opportunity id) and its functions. `undoable_table()` again | 1 (list grows) | Works: new table | Code revert |
| `20261223170000_document_library` | 9C | New `documents`, `document_versions`, `opportunity_documents`, guards, write functions, `list_legacy_document_files()`. New private bucket `documents` (10 MB, `job_attachment_types()`), with storage policies `documents_read` and `documents_insert`, own folder only, no delete policy. `undoable_table()` | 1 (list grows), 2 (new `storage.objects` policies, scoped to `bucket_id = 'documents'` and the caller's folder) | Works. `application_resumes` and `job_attachments` keep their rows, paths and buckets. Legacy files are copied in as new versions, never moved | Code revert. The bucket and files stay. Never empty the bucket: versions point at its paths |
| `20261224100000_self_ai_switch` | AI-off setting (beside 9G) | New `set_my_ai(p_on)`, security definer, writes only `auth.uid()`'s `account_access.ai_enabled`, refuses the owner, logs an action | Additive (a definer function that filters by caller) | Works: `set_user_ai` unchanged | Code revert. A forward migration could `revoke execute` on it |
| `20261224130000_resume_bases` | 9D | Loosens CHECKs on `resume_entries` / `resume_bullets` / `resume_skill_lines` (tags: any short key; kind: adds certification and `custom:<title>`). Adds nullable `resume_templates.tag_key`. Redefines `add_resume_entry`, `update_resume_template`, `add_resume_template` with the same signatures, plus new `remove_resume_template`, `resume_template_key()` | 6 (CHECKs dropped and re-added, wider) | Works: every CHECK only widens, the column is nullable, signatures kept | Code revert. Re-tightening the CHECKs would fail on rows using the new kinds, so don't. **History cost:** adding `tag_key` changes `to_jsonb(resume_templates)`, so Undo of a template action logged *before* this migration now reports a conflict (resume-bases-contract.md). Entry, bullet and skill actions are unaffected |
| `20261224210000_interview_events_prep_log` | 9E | New `interview_events` (one per callback), `interview_event_changes`, `prep_activity_types`, `prep_entries`, guards, write functions. `undoable_table()`. No column added to `callbacks`. The new functions write its existing columns, logged | 1 (list grows) | Works: `callbacks` keeps its shape. Debriefs, threads, `callback_counts`, inbox, MCP and chat unchanged | Code revert |
| `20261224220000_contacts` | 9F | New `contacts`, `contact_opportunities`, `contact_interactions`, guards, write functions, `resolve_opportunity_ids()`. A follow-up is an ordinary `reminders` row. `undoable_table()` | 1 (list grows) | Works: `reminders` and its functions are called, not altered | Code revert |
| `20261225120000_inbox_opt_in_review` | 9G-04 | Nullable `inbox_scan.opted_in_at`, new `set_inbox_scan()`, column grants to edit pending inbox updates | Additive | Works: old code ignores the column. **New code scans only when `opted_in_at` is set**, and nothing is backfilled, so every account, the owner's included, stops being scanned until they tap "Scan my inbox" (deliberate: 9G-04) | Code revert brings back scanning for `enabled` accounts |
| `20261225180000_archivable_career_modules` | 9H | Drops and re-adds `settings_archived_tabs_check` with `prep`, `contacts` and `resume` added. Redefines `set_tab_archived` | 1 (`set_tab_archived`, a settings write), 6 (CHECK widened) | Works: old code never sends the new keys | Code revert. Don't narrow the CHECK again: rows now hold the new keys |
| `20261225180100_career_modules_keep_hidden` | 9H | `update public.settings set archived_tabs = … || {prep,contacts,resume} where 'applications' = any(archived_tabs)`: accounts with Applications hidden get the three new modules hidden too, so no Home changes | 4 (not in the actions log, so not undoable) | Works: old code ignores unknown keys | Code revert is enough. A forward "undo" can't tell these keys from ones users set later, so leave the rows |

Every new table follows CLAUDE.md's rules: `user_id … default public.default_user_id() references
auth.users(id)`, an `owner_all` policy on `user_id = (select auth.uid())`, `user_id` first in
unique indexes, `deleted_at` soft delete, and no DELETE grant.

**Rollback in one line:** no Phase 9 migration needs undoing for prod's previous code to run
(each is expand-only). Backing out a feature means reverting its code on `main`. Schema changes
that turn out wrong are fixed forward in a new migration. Applied files are never edited, and no
table is dropped.

## 2. Stable IDs, user ids, paths, timestamps

Checked by stripping function bodies and listing each migration's top-level statements. The only
top-level DML in all eleven files:

- `20261223170000`: `insert into storage.buckets (…) values ('documents', …) on conflict …`, a
  new bucket row.
- `20261225180100`: the `update public.settings set archived_tabs = …` above. It changes
  `archived_tabs` only, not `id`, `user_id` or any timestamp.

Everything else is DDL or `create function`. So no Phase 9 migration rewrote a primary key, a
`user_id`, a storage path or a `created_at` of an existing row. No row is backfilled with an
opportunity id either. `opportunity_id()` derives it at read time from the earliest linked
to-apply row, or the application itself (`20261223141700`, lines 116–137). Applying a saved
role keeps its id.

The PGlite check (`scripts/check-snapshot-counts.mjs`) proves this on seeded data. It seeds two
users' applications, to-apply rows, reminders, callbacks with updates, LeetCode, a resume PDF on
a pre-per-user path and an attachment. It snapshots, replays every Phase 9 migration, snapshots
again, and the compare finds nothing lost or changed.

## 3. Routes, endpoints, MCP, extension, exports

### Screens (`app/`)

| Address | Change | Old links |
|---|---|---|
| `/tabs/recruiting` | Bare address is now the Recruiting overview (9H). With a query string it still redirects through `legacyHref`, as before | Old `?tab=…` links still land on their page |
| `/tabs/documents`, `/tabs/documents/[id]` | Added in 9C, then Documents moved inside Resume: both now `redirect()` to `RESUME_DOCUMENTS` / `documentHref(id)` | Saved document links open the same document |
| `/tabs/resume`, `/tabs/resume/base`, `/tabs/resume/documents/[id]` | One Resume page with Documents inside (new pages) | — |
| `/tabs/contacts`, `/tabs/contacts/[id]`, `/tabs/prep` | New (9F, 9E) | — |
| `/tabs/applications/[id]` | Kept. The connector's `talos_page` still points here | Works |
| `/tabs/callbacks/[id]` | Now an event page (9E) | Same ids, same address |
| `/settings/career`, `/settings/ai` | New (9H Career setup; the AI switch) | — |
| `/tabs/content` | Redirects to the Content category of Journals. Journals work landed in the same window, not Phase 9 | Works |

No page was deleted (`git diff --diff-filter=D 50298ff^1 HEAD -- app` is empty).

### API routes

- New: `GET /api/extension-package` (the add-on zip, 9G-02) and `/api/product-docs` (Copy app
  context in Settings > Data).
- Changed: `/api/google/disconnect` also turns the inbox scan off (9G-04).
- `/api/extension/{capture,to-apply,undo,resume}`: route files unchanged. `lib/extension/capture.ts`
  now goes through `normalizeCapture` and the shared duplicate finder. `location` and
  `employment_type` are optional, and older add-ons send none. Response statuses and HTTP codes
  are the strings 0.3.x popups switch on (9g-audit.md). The resume hand-off's server code is
  untouched, so 0.3.1, 0.4.0 and 0.4.2 all attach (capture-contract.md §6.1). Not re-run here
  against a real 0.3.1 install.
- `/api/mcp`: route unchanged; tools changed below.

### Extension

`0.3.1 → 0.4.2`. The page ↔ add-on messages (`ping`, `connect`), the token format, the fixed
extension id and `ALLOWED_BASES` are unchanged (`CONNECTABLE_ORIGINS`, kept equal by
`tests/unit/extensionConnect.test.ts`). Old installs keep saving. They don't get generic posting
extraction or the Attach resumes setting until updated.

### MCP connector tools

- `add_application`: `resume_name` is gone from the schema, and `position` no longer defaults to
  "SWE". Called without a role, it returns `needs_input` ("Which role did you apply for at …?")
  and writes nothing (owner's decision, 2026-12-25). `position` stays out of `required`, so an
  old client gets a question, not a schema error. A stale client that still sends `resume_name`:
  the server doesn't validate against `additionalProperties`, and `run` never reads it, so it is
  dropped silently. Receipts add `possible_duplicate_of`.
- `read_journal_entries`: removed (2026-12-24, privacy: no connector tool reads a journal). A
  stale client calling it gets `refused / unknown_tool`.
- `period_overview` (overview.ts): a season gives only its name and dates, never its plan or
  updates (privacy). Same arguments, and the `season` section is gone from `include`.
- `interview_day_sheet` (interview.ts) and `add_application`: `resume_name` is no longer returned.
- All other tool names and arguments are unchanged.

### Exports (`lib/exports`)

- New: `contacts`, `prep`. Changed: `callbacks` (event columns: time, round, status, where, who, prep notes, history; blank before 9E's migration),
  `journals` and `longterm` (journal unification and seasons, not Phase 9). Snapshots in
  `tests/unit/exportAll.test.ts` were updated on purpose by those branches.

## 4. Backup before ship

Supabase's backup status for prod (`qneiloaifvvepvvyvvft`) and staging is **not known** here,
and a builder can't read it. Before the next ship, the owner should check:

1. **Dashboard → Database → Backups.** Is there a daily backup from today? Is Point-in-Time
   Recovery on (a paid add-on)? Without PITR, a restore goes back to the last daily backup and
   loses everything written since.
2. **Take a data dump anyway** from the main checkout (linked to prod; read-only):
   `npx supabase db dump --data-only -f ~/talos-backups/prod-$(date +%F)-data.sql`. Also run it
   with `--schema storage`, which holds the file index, not the files. Keep the dumps outside the
   repo.
3. **Download the files.** Database backups don't contain Storage file contents. Buckets:
   `resumes`, `job-attachments`, `documents`, `journal-photos`, `letter-pictures`.
   `npx supabase storage cp -r ss:///<bucket> ~/talos-backups/storage-$(date +%F)/<bucket> --experimental`
   per bucket. Check the CLI's current flags first (`npx supabase storage --help`), since the
   storage commands are marked experimental.
4. **Snapshot counts**: `node scripts/snapshot-counts.mjs --env .env.local --all --out ~/talos-backups/before.json`
   before ship, the same with `after.json` once ship finishes, then `--compare` (§6).

**Restoring attachments.** Rows store their files' paths (`application_resumes.pdf_path`,
`job_attachments.file_path`, `document_versions.file_path`, `opportunity_documents.file_path`),
and Phase 9 moved none. So copying the downloaded folders back to the same bucket and path
(`npx supabase storage cp -r <local>/<bucket> ss:///<bucket> --experimental`) reconnects every
row to its file. The `documents` bucket has no delete policy, so users can't remove those files.
The only file deletes in the app are the older resume and attachment purge, and journal photos.

## 5. Preserved

- **No-AI**: `account_access.ai_enabled` is not touched by any Phase 9 migration. `set_user_ai`
  (the owner's switch per user) is unchanged. `set_my_ai` adds the user's own switch and refuses
  to turn the owner's AI off. Recruiting screens hide Copy as prompt in no-AI mode (9D review).
- **Owner-only gates**: no Phase 9 migration mentions `is_owner()` or any `*_owner_only`
  function. `provision_user` keeps `is_owner_user(p_user)` for switches and onboarding exactly as
  before. The software-engineering prep trackers stay optional configuration (9E/9H), not owner
  gates.
- **Attachments**: `application_resumes` and `job_attachments` rows, paths and buckets are
  unchanged (`20261223170000` header). Library copies are new versions with source
  `legacy_copy`.
- **History and Undo**: every new write function logs `public.actions`, and every new table is in
  `undoable_table()`. No column was added to a table Undo already compares, apart from
  `resume_templates.tag_key` (§1, row 9D). The one backfill (`20261225180100`) touches only
  `settings.archived_tabs`, which was never undoable.
- **Privacy**: no new table is read by chat, MCP, review packets or the weekly email (each
  migration's header). The connector lost its last journal reader and stopped returning season
  text.

## 6. Snapshot tool: `scripts/snapshot-counts.mjs`

Read-only, and it says so in its header. Rows are read through PostgREST GETs, which PostgREST
runs in a READ ONLY transaction, and files through the Storage list API.
`tests/unit/snapshotCounts.test.ts` fails if code under `scripts/snapshot/` calls insert, update,
upsert, delete, rpc, upload, move, copy or remove, or contains writing SQL.

```sh
node scripts/snapshot-counts.mjs --env .env.staging.local --all --out before.json
node scripts/snapshot-counts.mjs --env .env.staging.local --user <uuid> --out before.json
node scripts/snapshot-counts.mjs --compare before.json after.json   # exit 1 on a problem
```

- **Covers** the tables in `scripts/snapshot/snapshotTables.mjs`: every recruiting table, every
  table Phase 9 created, plus `settings`, `inbox_scan`, `pending_inbox_updates`,
  `account_access`, `user_features`, `home_cards`, `reminders` and `actions`.
- **Records**, per user and table: live and soft-deleted counts, and per row a hash of `user_id`,
  key, `created_at` and, for file rows, the storage path. Per user: files by bucket, each hashed.
  A file belongs to the user whose row names it, else the user its first folder names. Ids
  appear in clear; names, notes, bodies and file names don't.
- **Fails** on: a row lost, a reference changed, a row soft-deleted since, a table gone, a file
  gone, or snapshots of different projects or scopes. Added and restored rows, and count
  changes, are printed as notes.
- **Limits**: tables are read one after another, not in one transaction, so take both snapshots
  while nobody writes. Ship's own window is the natural one. A snapshot file is never
  overwritten.
- **Tested** only on PGlite (`scripts/check-snapshot-counts.mjs`, part of `npm run db:checks`)
  and with a stand-in client in the unit test. A builder never ran it against staging or prod.
