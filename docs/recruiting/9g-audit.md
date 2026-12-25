# 9G-01 audit: how a job gets into TALOS, as of 2026-12-25

The inventory behind [capture-contract.md](capture-contract.md). Read from the code and
migrations on `prestaging` at `cf16f8d`; nothing was run against prod. Row counts and
real-data shapes are open questions, answered by the read-only SQL in §6.

## 1. The paths

"Opportunity" below is the 9A meaning ([opportunity-contract.md](opportunity-contract.md)): an
open to-apply row (`application_reminders`) or a live application (`applications`).

### 1.1 Manual: Add opportunity sheet (Applications tab +)

| | |
|---|---|
| Entry | `components/NewJobSheet.tsx`, from `/tabs/applications` (and Recruiting). Prefill from `?company=/position=` only. |
| Fields | Organization, Role (required); Link; under More details: Job description, Location, Employment type, Notes; Already applied (+ Date applied, Status). |
| Write | `addOpportunity` → `add_job(p_company, p_position, p_url, p_jd, p_date, p_applied, p_status, p_tool='manual')` (one action), then `add_job_attachment` (note) and `set_opportunity_details` (location/type), each its own action, all under one Undo toast. |
| Validation | Sheet: org/role non-blank, date when applied, `jobLink` (trim, bare `host/path` gets `https://`, http(s) only, ≤2048). SQL `add_job`: same, plus description ≤200,000. No name length limit. |
| Duplicates | Before saving, `loadDuplicateCandidates` (every live application + open to-apply, paged, browser client under RLS) → `findDuplicateOpportunities`: same organization+role (NFKC, trim, collapse spaces, case) **or** same link (scheme, `www.`, fragment, trailing `/` and host case ignored). Shows up to 3 with "same link", Open it / Save anyway / Back. SQL `add_job` also refuses a second **open to-apply** row with the same name (lower/trim), so Save anyway can't make one. |
| Shows values before saving | It is the form. |
| Undo | Toast with every action id → `undo_actions`. |
| Auth | Session (cookie), RLS. |
| AI | None. |
| Profession words | Neutral since 9B ("Organization", "Company, employer or school", "Job title"). |

### 1.2 Link

There is no separate link path: "by link" is the same sheet with only Link filled in by hand
or from a phone's share sheet (bare `jobs.example.com/…` is accepted). TALOS never fetches the
link server-side, so nothing is prefilled from it in the app. Prefill from a posting is only
the extension (1.4).

### 1.3 CSV import

| | |
|---|---|
| Entry | `components/ApplicationsImport.tsx` (Settings > Data, Applications tab). Paste or choose a CSV/TSV, ≤1 MB, ≤5,000 rows. |
| Fields | Company, Position, Applied date (required); Status, Link (optional). Columns guessed (`guessImportColumns`), user-adjustable. **No** description, location, employment type: imports are applications only, never to-apply. |
| Write | `import_applications(p_rows, p_duplicates 'skip'|'replace', p_tool='import')`: all rows or none, one action per written row, `source='import'`, `import_id`. |
| Validation | `lib/applicationsImport.ts` mirrors the SQL: company/position non-blank, date ISO or US M/D/YYYY (`importDate`), status must be one of the user's (`liveMatch`), link must already start with `http(s)://` (a bare host is refused here, unlike the sheet), ≤2048, a row repeating an earlier one (lower/trim) is refused. A bad row is skipped, never repaired. No name length limit. |
| Duplicates | `existingKeys`: company+position (`importKey`: lower/trim) of every live **application** only. Matching rows are counted "already there" and the user must pick Skip all / Replace all (SQL matches the same key). **No link comparison and no to-apply comparison**: a row for a job on the to-apply list is imported and the `applications_close_apply_reminders` trigger silently checks the to-apply row off. |
| Shows values before saving | Yes: every row (first 300 drawn), errors, counts. |
| Undo | One toast for the whole import (`action_ids`). |
| Auth / AI | Session, RLS. No AI. |
| Profession words | Placeholder sample is `Acme,Software Engineer`. Labels "Company", "Position". |

### 1.4 Chrome extension: capture

| | |
|---|---|
| Entry | Toolbar popup (`extension/popup.js`) on the active tab, only on click. `gatherPage` runs once in the page (`activeTab` + `scripting`): JSON-LD scripts (≤20), `document.title`, the selection, else `main`/`[role=main]`/`article`/body text (≤50,001 chars). |
| Extraction | `extension/extract.js` (pure): company/role from the first JSON-LD `JobPosting` (`hiringOrganization.name`, `title`), else from three unambiguous title shapes (Greenhouse "Job Application for R at C", "R @ C", "R at C"). Description = selection, else page text, cut at 50,000. Location, employment type and JSON-LD `description` are **not read**. Unreadable page (chrome://, Web Store, scripting error) → URL only with "fill in the fields yourself". LinkedIn is refused outright (its terms). |
| Fields sent | `POST /api/extension/capture` `{ action: 'to_apply'|'applied', company, role, url, job_description, reminder_date?, to_apply_id?, confirm_replace_reminder?, update_existing_description?, expected_to_apply_id? }`. |
| Write | `lib/extension/capture.ts` `runCapture`: `extension_find_matches` then `extension_save_to_apply` / `extension_mark_applied` / `extension_attach_to_apply` / `set_(reminder_)job_description`, `p_tool='extension'`. Each capture is one transaction; extra actions are grouped in `extension_capture_actions`. |
| Validation | `validateCapture`: action enum, company/role trimmed non-blank ≤300, link http(s) ≤2048 (no bare-host leniency), description ≤200,000 kept verbatim, dates ISO, ids UUID. |
| Duplicates | SQL `extension_find_matches`: **exact** `posting_url = btrim(p_url)` or `lower(btrim(company/position))` equal, among live applications and open to-apply rows. `decide`: to-apply + any match → "already saved" (no Save anyway); applied → matching application is "already saved", else a matching to-apply row is moved to applied. A trailing slash or `www.` difference is not a match here, though it is in the sheet. |
| Shows values before saving | Yes, an editable preview; the response is shown with a 10 s Undo. |
| Undo | `POST /api/extension/undo {action_id}` → `extension_undo` (only `tool='extension'` actions, whole capture). |
| Auth | `Authorization: Bearer talos_ext_<64 hex>` (hash in `extension_tokens`), Origin must be `chrome-extension://` (pinned id when `TALOS_EXTENSION_ID`), account not paused; then `userClient(token user)`: RLS. `credentials: omit`. |
| AI | None. |
| Profession words | Neutral text in the popup; manifest description mentions Overleaf. |

### 1.5 Chrome extension: to-apply picker

`POST /api/extension/to-apply {}` → `extension_open_to_apply()` → `{ status: 'ok', items: [{ id,
company, position, noted_date }] }`. Read-only. Saving onto a picked item sends `to_apply_id`
and skips matching entirely.

### 1.6 Chrome extension: resume (Overleaf)

After a save the popup stores `resumeTarget = { kind, id, company, role, at }` (the response's
`row`). `background.js` watches `chrome.downloads`; the next **Overleaf** PDF (host
`*.overleaf.com`/`*.overleafusercontent.com`, `mime` pdf or `.pdf`) completed within 2 h is
fetched again from Overleaf and `POST /api/extension/resume?kind=application|to_apply&id=<uuid>`
(raw PDF ≤5 MB, `%PDF-` checked) → upload to `resumes` bucket + `attach_resume_pdf(p_tool=
'extension')`. A to-apply target applied since attaches to its application. Notification with
Undo (`/api/extension/undo`). One resume per save. Overleaf is the only source: any other PDF
download is ignored without being read. (`lib/resumeImport.ts` is a different thing: the
owner's one-time LaTeX bank import.)

### 1.7 Chat (TALOS assistant)

`lib/agent/tools.ts` `add_application` (applied), `plan_application` (to-apply →
`add_application_reminder`), `update_application`, `log_callback`. The model fills arguments from
the message; code re-checks every one (`check` → missing-fields card / ready card with fields and
warnings), the user taps to save (`commit`). Applied + matching open to-apply (exact name,
`ilike`) → `apply_application_reminder`, else `save_application`. Duplicate rule: only the same
company+role **on the same day** is warned about. No link, description, location. Undo: the card's
action id. Auth: session, RLS. **AI**: Claude reads the user's message (never journals); AI off →
`AiOffError` 403 before any call. **Profession**: a role not named defaults to **"SWE"**
(`DEFAULT_POSITION`), prompt examples are tech companies.

### 1.8 MCP connector

`lib/connector/recruiting.ts`, `POST /api/mcp` (token `?token=` or OAuth bearer →
`connectorUser` → `userClient`). Tools and arguments (external contract, §3):
`add_application { company*, position?, applied_date?, status?, confirmed?, confirm_token?,
source_text* }`, `update_application_status { company?, which?, status*, application_id?, …,
source_text* }`, `log_callback { … }`. Values must appear in `source_text` (owner's words). Same
SQL writes as chat, `p_tool='mcp:<tool>'`; `undo_last` reverts. Duplicates: same company+role on
the same day → `needs_input` with a confirm token; open to-apply rows closed by the save are named
in the question. No link/description. AI: none server-side (the caller is the user's own Claude).
**Profession**: position defaults to "SWE"; description text says "SWE". *(Since removed: a role
not named is asked for, owner's decision 2026-12-25.)*

### 1.9 Inbox scan (Gmail)

Opt-in (Settings > Inbox, Google read scope). `scanInbox` (cron or button, service role on the
user's behalf, every read names the user) searches Gmail with a wide query (`inboxQuery`,
including "hackerrank", "codesignal", "hirevue": tech assessment vendors), and for each new email
calls Claude (`classify`: subject, sender, first 6,000 chars of text) to label it confirmation /
oa_invite / interview_invite / rejection / irrelevant with company and role; the company must
appear in the email. `matchApplication` (normalized company, contains-match) → `proposal` →
`pending_inbox_updates`. **Nothing changes in Applications** until the user taps Yes in
`InboxBanner` → `apply_inbox_update` (update status or `save_application` with role or
'Unknown role', plus a callback for OA/interview invites, `p_tool='inbox'`, undoable); Dismiss
deletes the pending row. AI off → `AiOffError`, the scan stops for that user. Statuses proposed
are the starting names ('OA Stage', …), mapped to the user's live names on apply.

## 2. Where paths disagree about what an opportunity is

| Question | Manual | CSV | Extension | Chat / MCP | Inbox |
|---|---|---|---|---|---|
| Creates to-apply? | yes (default) | never | yes | chat `plan_application` only | never |
| Employer/role required | both | both | both | company; role asked for (was "SWE") | company; role 'Unknown role' |
| Name length limit | none | none | 300 | none | 80/120 (labels) |
| Link accepted | bare host → https | must start http(s) | must start http(s) | not taken | not taken |
| Description | optional | not taken | page text/selection | not taken | not taken |
| Location / type | optional | not taken | not read | not taken | not taken |
| Same link = duplicate | normalized | **no** | **exact string only** | no | no |
| Same employer+role | NFKC, collapse spaces | lower/trim, applications only | lower/trim | same role + same day only | normalized contains-match (to target an update, not to flag) |
| Against to-apply rows | yes | **no** (trigger checks them off silently) | yes | open row checked off | no |
| Duplicate outcome | flagged; Save anyway (except a 2nd open to-apply row) | Skip all / Replace all | "already saved", no way to save a second | warning / confirm | — |

Every path trims employer and role and stores them otherwise as typed; descriptions are kept
verbatim everywhere they are taken.

## 3. External contracts that must not break

- **Extension HTTP API** (`/api/extension/{capture,to-apply,undo,resume}`, POST + OPTIONS): the
  request fields in 1.4–1.6; responses `status ∈ saved | unchanged | updated | exists |
  confirm_reminder | invalid | changed | refused | error | unknown | unauthorized` with `row {
  kind: 'application'|'to_apply', id, company, role }`, `action_id`, `description_kept`,
  `reminder ∈ set|replaced|not_set|none`, `from_to_apply`, `has_description`,
  `description_version` (32 hex), `reminder_not_set`, `existing { id, due_date }`, `to_apply_id`;
  undo `undone | already_undone | not_found | refused | conflict | invalid | unknown`; resume
  `saved {action_id, pdf_name} | invalid | changed | error | unknown`; HTTP codes 200/400/401/403/
  409/413/500/502/503. Installed popups (0.3.x) switch on these exact strings; an unknown status
  is shown as "isn't known whether this was saved".
- **Extension ↔ page messages** (`externally_connectable`, `extension/connect.js`):
  `{type:'ping'}` → `{ok:true, version}`; `{type:'connect', token, base}` → `{ok:true, version}` or
  `{ok:false, error:'origin'|'type'|'token'|'base'|'storage'}`. Fixed extension id (manifest
  `key`), `TOKEN_RE /^talos_ext_[0-9a-f]{64}$/`, `ALLOWED_BASES`.
- **Extension local storage**: `base`, `token`, `resumeTarget {kind,id,company,role,at}`.
- **MCP tool names and arguments**: `add_application`, `update_application_status`,
  `log_callback`, `undo_last` (and the rest of the registry); receipts' keys (`table`, `row_id`,
  `action_id`, …); `needs_input` + `confirm_token`.
- **Stable IDs clients hold**: `row.id` from capture (to-apply or application id; `opportunity_id()`
  resolves either), `action_id` for Undo, `application_id` options in MCP, `resumeTarget.id`.
- **SQL functions old prod code calls during a deploy**: `extension_find_matches`,
  `extension_save_to_apply`, `extension_mark_applied`, `extension_attach_to_apply`, `add_job`,
  `import_applications`: none may change signature in 9G (expand only).

## 4. Profession assumptions

- ~~Chat and MCP default a missing role to "SWE"~~: both now ask for the role (Chat in 9G-04, MCP
  after the owner's 2026-12-25 decision). Tool descriptions and examples were tech companies.
- Inbox query names HackerRank, CodeSignal, HireVue; the `oa_invite` kind and 'OA Stage'.
- CSV placeholder `Software Engineer`.
- Extension extraction itself is neutral (JSON-LD and title shapes), but only reads two fields:
  postings from hospital, school-district, retail and government boards (Workday, iCIMS, Taleo,
  SchoolSpring, USAJOBS, NHS Jobs) carry location and employment type in their JSON-LD, which it
  drops, and many have no main text block, so the description is the whole page.
- Resume hand-off assumes Overleaf.

## 5. AI, budgets and privacy per path

Manual, link, CSV, extension capture/picker/resume and MCP make **no** model call, so they work
with AI off. Chat and the inbox scan call Claude through `callClaude` → `assertUnderCap`
(AI off → `AiOffError`, caps → `OverCapError`). No capture path reads journals or Season text;
the inbox sends only the email; job descriptions are never logged by the extension routes.

## 6. Open real-data questions (read-only SQL, not run against prod)

```sql
-- Live applications and open to-apply rows that share employer + role (possible duplicates today).
with live as (
  select 'application' kind, lower(btrim(company)) c, lower(btrim(position)) p from public.applications where deleted_at is null
  union all
  select 'to_apply', lower(btrim(r.company)), lower(btrim(r.position)) from public.application_reminders r
  left join public.applications a on a.id = r.application_id and a.deleted_at is null
  where r.deleted_at is null and a.id is null
)
select count(*) as groups, sum(n) as rows from (select c, p, count(*) n from live group by c, p having count(*) > 1) g;

-- How many have a link, and how many links would match only after normalization
-- (scheme, www., trailing slash, fragment, host case).
select
  count(*) filter (where posting_url is not null) as with_link,
  count(*) as total,
  count(distinct posting_url) as distinct_raw,
  count(distinct regexp_replace(regexp_replace(lower(split_part(regexp_replace(posting_url, '^https?://(www\.)?', ''), '/', 1)) || '/' ||
        split_part(regexp_replace(posting_url, '^https?://(www\.)?[^/]*/?', ''), '#', 1), '/+(\?|$)', '\1'), '/$', '')) as distinct_normalized
from public.applications where deleted_at is null;

-- Same link on two live records with different employer/role.
select count(*) from public.applications a join public.applications b
  on a.id < b.id and a.posting_url = b.posting_url
 and (lower(btrim(a.company)), lower(btrim(a.position))) <> (lower(btrim(b.company)), lower(btrim(b.position)))
where a.deleted_at is null and b.deleted_at is null;

-- Writes by path (who captures what).
select tool, table_name, count(*) from public.actions
where table_name in ('applications', 'application_reminders') and before is null
group by tool, table_name order by count(*) desc;

-- Roles saved as the chat/MCP default.
select count(*) from public.applications where deleted_at is null and position = 'SWE';
-- Names over the extension's 300-character limit (would the contract limit refuse real rows?).
select count(*) from public.applications where length(company) > 300 or length(position) > 300;
```
