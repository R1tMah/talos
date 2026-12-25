# 9I-05: privacy, isolation, revocation, exports, undo and AI off for Phase 9

Checked 2026-12-25 on branch `9i-privacy`, which starts at `prestaging` 6e5bbe3. Every
"verified" row names the test that fails when the protection is removed. Each new test was
proven load-bearing by breaking the code on purpose. PGlite scripts run with
`PGLITE_DIR=<dir> node scripts/<name>.mjs` and never touch staging or prod.

**Result:** no privacy or isolation failure found in Phase 9. There are three gaps: the
Applications tab export, a library export, and the two journal paths the owner already
knows about. There is also one stale check script. See Findings.

## 1. RLS on Phase 9 tables

| Check | Status | Test |
|---|---|---|
| A second user can't select, update, delete or forge (insert as the owner) rows in `application_status_stages`, `opportunity_details`, `documents`, `document_versions`, `opportunity_documents`, `interview_events`, `interview_event_changes`, `prep_activity_types`, `prep_entries`, `contacts`, `contact_opportunities`, `contact_interactions`, `resume_templates`, `resume_entries`, `pending_inbox_updates`, `inbox_scan`. Each starts with an owner row written through the app's own functions. | Verified | `check-user-isolation.mjs` › `Phase 9 <table>: …` (5 checks per table) |
| Every write and read policy on those tables is pinned to `user_id = (select auth.uid())`. This is checked separately because guard triggers on child tables refuse a forged insert (23503) before the policy runs, which would hide a missing policy. | Verified | `Phase 9 <table>: every write policy is scoped to auth.uid()` |
| Phase 9 write functions answer `not_found` for another user's ids (details, document, link, prep entry, contact, base, event status) | Verified | `Phase 9: the second user's functions treat the owner's ids as not found`; also each feature's own script (`check-document-library`, `check-contacts`, `check-interviews-prep`, `check-resume-bases`, `check-opportunity-foundation`, `check-opportunity-details`, `check-inbox-opt-in`) |
| `user_id` leads every unique index on every user table, Phase 9 or not. Two kinds are exempt: indexes containing the row's own `id` (already unique per row, such as `document_version_pair`), and `invites`, which is owner-only with globally unique email and code. | Verified | `every unique index on a user's table leads with user_id` |
| Load-bearing proof | | A leaky `contacts` policy, a non-user unique index on `contact_opportunities`, and `prep_entries` dropped from `undoable_table` each made the matching checks fail |

## 2. Per-user document access

| Check | Status | Test |
|---|---|---|
| Library paths are `<user>/<document>/<file>`. Upload outside the caller's folder is refused, and so is creating a document from another user's path or a missing file | Verified | `check-document-library.mjs` › `create refuses a path outside the caller's folder…`, `another user can't read (sign) or upload into the owner's folder` |
| A guessed path in another user's folder can't be read (so Storage won't sign it) | Verified | same script; `check-user-isolation.mjs` › `Phase 9: the second user can't sign (read) the owner's document file`; resumes and job attachments in `check-user-storage.mjs` |
| Stored files can't be updated or deleted by anyone through the API | Verified | `check-document-library.mjs` › `nobody can update or delete a stored document file` |
| Links last 60 seconds and are signed with the user's own session, never the service key. This covers library files, resume PDFs and job attachments | Verified | `tests/unit/documentLinks.test.ts` (a 3600-second link fails it) |
| Storage's own signing endpoint, and its enforcement of type and 10 MB | Not testable locally | On staging: open a document, copy the link, and check that it stops working after a minute. Paste a document link's path with another user's id swapped in and check that it fails. |

## 3. Integration revocation

| Check | Status | Test |
|---|---|---|
| A revoked extension token is refused (401) on the next request. The token is looked up on every request with no cache, and nothing is written | Verified | `tests/unit/extensionServer.test.ts` › `rejects no token and a revoked token with 401, writing nothing`, `matches a live hash, never a revoked one…` |
| A paused account's extension token is refused even when the token was made after the pause | Verified | `tests/unit/extensionServer.test.ts` › `a live token of a disabled account is refused with 403, writing nothing` |
| Connector OAuth: an access or refresh token issued before a revoke is refused on the next call | Verified | `tests/unit/oauth.test.ts` › `revoked tokens and disabled accounts` |
| Connector static `TALOS_MCP_TOKEN`: read from the environment on every request, so rotating it refuses the old one at once | Verified (code) | `tests/unit/oauth.test.ts` › `a token … signed before TALOS_MCP_TOKEN rotated, is 401`. Rotating the Vercel value is the owner's step |
| Turning Scan my inbox off stops the very next scan, from the cron or Scan now, before any mail is read or any model is called | Verified | `tests/unit/spendCap.test.ts` › `9I: turning Scan my inbox off stops the very next scan…` (new). The opt-in is cleared on off: `check-inbox-opt-in.mjs` |

## 4. Legacy links

| Check | Status | Test |
|---|---|---|
| Old pages (`/tabs/documents`, `/tabs/documents/[id]`, `/tabs/applications/resume-bank`, `/tabs/interviews`, recruiting sub-tabs) redirect to pages that exist, and never to another redirect | Verified | `tests/unit/standaloneTabs.test.ts` › `the old pages redirect, and a redirect never points at another redirect` |
| Extension 0.3.1 saves and resume requests are still accepted and answered with the keys that version knows | Verified | `tests/unit/captureContract.test.ts` › `a 0.3.1 save is accepted…`, `the extension's resume request is the same from 0.3.1, 0.4.0 and 0.4.2…` |
| A removed or unknown connector tool (such as the old `read_journal_entries`) returns an error result, not a crash or data | Verified | `tests/unit/connector.test.ts` › `an unknown tool is an error result` |

## 5. Exports

| Check | Status | Test |
|---|---|---|
| Exports and Download backup read through the signed-in session, so RLS limits them to the caller's rows. No service key or minted token is used | Verified | `tests/unit/exportScope.test.ts` (new); RLS itself in §1 |
| Download backup carries every Phase 9 table (`pending_inbox_updates` is left out on purpose, with its reason written into the file) | Verified | `tests/unit/exportScope.test.ts`, `tests/unit/backup.test.ts` |
| Callbacks export carries interview events and their history. Contacts and Preparation have their own exports. Snapshots are current | Verified | `tests/unit/exportAll.test.ts` |
| Applications export: no location, employment type, stage or linked documents | **Gap** | See Findings |
| Document library: no tab export, only Download backup | **Gap** (a listed follow-up in `document-library-contract.md`) | See Findings |

## 6. Undo

| Check | Status | Test |
|---|---|---|
| `undoable_table` lists every Phase 9 table that Undo touches | Verified | `check-user-isolation.mjs` › `undoable_table lists every Phase 9 table Undo touches` |
| One write per table logs to `public.actions` under that table, then undoes and redoes: `opportunity_details`, `application_status_stages`, `contact_interactions`, `contact_opportunities`, `opportunity_documents`, `prep_entries`, `resume_entries`, `resume_templates` | Verified | `check-user-isolation.mjs` › `Undo of the owner's last <table> write…` |
| `documents`/`document_versions`, `interview_events`/`interview_event_changes`, `contacts`, `prep_activity_types` | Verified | `check-document-library` › `Undo of a create with its file reverts all three steps`; `check-interviews-prep` › `Undo of the reschedule…`, `rename: … Undo puts the old name back`; `check-contacts` › `Undo of an add soft-deletes the contact` |
| `inbox_scan` (`set_inbox_scan`) isn't undoable by design: it's a switch, and turning it back on is a fresh opt-in | By design | `check-inbox-opt-in.mjs` |

## 7. AI off

| Check | Status | Test |
|---|---|---|
| Every model call goes through `callClaude`, which refuses AI-off users before the SDK is touched. No other file builds an SDK client or names the API host | Verified | `tests/unit/modelContextPrivacy.test.ts` › `only callClaude constructs the SDK client…` (new); `tests/unit/noAiMode.test.ts` › `callClaude with AI off` |
| Chat capture becomes Quick log: rules only, no model | Verified | `noAiMode.test.ts` › `chat with AI off (Quick log)` |
| Connector refuses AI-off users' tokens, failing closed when the flag can't be read | Verified | `noAiMode.test.ts` › `the connector refuses their tokens…` |
| Inbox: the cron leaves AI-off users out, and Scan now is refused by the `callClaude` gate (`why: "ai_off"`) | Verified | `noAiMode.test.ts` › `the Inbox cron leaves them out`; gate above |
| Resume tailoring and Copy as prompt call no model (clipboard only) | Verified | `tests/unit/promptSources.test.ts`; not in the model-caller list |
| A new model caller can't slip in unreviewed | Verified | `modelContextPrivacy.test.ts` › `the files that call Claude are exactly the reviewed list` |
| The user's own Settings > AI switch | Verified | `check-self-ai-switch.mjs`, `check-no-ai-mode.mjs` |

## 8. Journals and Seasons

| Check | Status | Test |
|---|---|---|
| No model caller, and no loader feeding one, reads `notes`, `seasons`, `season_notes`, `season_journals`, `future_letters`, `future_letter_ids` or `eod_answers` | Verified | `modelContextPrivacy.test.ts` › `no model caller or its loaders reads a table of private writing` |
| Chat's built prompt over an account whose every journal entry, Season plan, update, letter and EOD answer is marker text contains journal *names* only | Verified | `modelContextPrivacy.test.ts` › `chat: the context loadCtx gives callModel…` (a `loadCtx` that read `notes` failed it) |
| Inbox's prompt is the email alone | Verified | `modelContextPrivacy.test.ts` › `inbox: the email is all the model gets` |
| Connector tools return no Season, journal or letter text | Verified | `tests/unit/connectorPrivateText.test.ts` |
| Copy as prompt takes only the wording, bases and the job's saved resumes | Verified | `tests/unit/promptSources.test.ts` |
| Mock interviews (owner-only) send only the company, role, context and PDF the owner types into the form | Verified (source) | `modelContextPrivacy.test.ts` loader check covers `app/api/mock/*` |
| The two known gaps are the only paths | **Confirmed** | See Findings |

## Findings

1. **The known journal gaps are the only ones, and one of them can reach recruiting records.**
   Every other model path was checked above. These two send text the user typed in that
   message, never stored entries:
   - **Chat, journal text with no chip or prefix** (`lib/agent/run.ts` `callModel`). This
     includes a custom journal's text without its prefix. The message goes to Claude with
     every tool. **It can land in recruiting data.** For example, "Rough interview at Acme
     today, I felt like a fraud" can come back as `log_callback`, whose `debrief` is the
     user's words verbatim (`lib/agent/tools.ts:2173`, falling back to the whole message).
     LeetCode `notes` work the same way. Once saved, those fields are recruiting records that
     the connector returns to Claude. It is still not a context builder reading journals:
     the text arrives as the message being filed.
   - **One-shot `EOD: …`** (`lib/agent/eod.ts` `extract`). The model can only fill
     `work_journal`, `personal_journal`, `content_idea`, `talos_idea` and `spending`, and its
     prompt carries only spending categories. **It can't reach recruiting data or context.**
     Question-by-question EOD keeps journal answers away from the model. Only Applications,
     Callbacks and other tool targets go through chat's model, and those are that tab's
     answers.
2. **The Applications export misses Phase 9 fields.** `lib/exports/applications.ts` /
   `applicationsExport` gives Date, Company, Position, Status, Resume and optionally the job
   description. It leaves out location and employment type (`opportunity_details`), the
   picked stage and closure reason, and linked library documents. Failing case: save
   details for an application, export Applications, and the location is absent. All of it
   is in Download backup. Not fixed: it changes the export's columns and snapshot, which is
   a product choice.
3. **The document library has no tab export** (only Download backup). Its contract already
   lists this as a follow-up.
4. **A stale check outside Phase 9.** `scripts/check-user-storage.mjs` fails 4 of 60
   (`a user turns Google on and off themselves`, `google_status: switch on…`,
   `inbox_scan_tick: pings once…`, `future_letters_tick: …waits on its writer's Google`).
   Google became owner-only in `20261213210000_settings_simple.sql`, after the script was
   written, so a non-owner can no longer turn it on. The migrations are behaving correctly;
   the script needs updating to use the owner, or to expect `refused`.
5. Not Phase 9, noted only: letter pictures are signed for an hour (`lib/lettersData.ts:140`),
   not a minute.

## Not testable locally (owner, on staging)

- Real Storage signing: open a library document and its link stops working after about a
  minute. Swap another user's id into the path and the link fails.
- `npm run test:db` files for Phase 9 (`document_library.sql`, `contacts.sql`,
  `interviews_prep.sql`, `opportunity_*.sql`) run against prod, where 9D–9F aren't applied
  yet. The coordinator can run them against staging after promote.
- Revoke an extension token in Settings > Extension, then save a job from the extension:
  it should say the token is missing or revoked.
- Turn Scan my inbox off in Settings, then press Scan now: it should ask you to turn it on
  first.
