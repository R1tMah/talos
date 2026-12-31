# Recruiting capture contract — v1

**Version** `v1` (`lib/capture/CAPTURE_CONTRACT_VERSION.ts`). **TypeScript** `lib/capture/`.
**Tests** `tests/unit/captureContract.test.ts`. **Inventory** [9g-audit.md](9g-audit.md).
Builds on [opportunity-contract.md](opportunity-contract.md) v1 (what an opportunity is, IDs,
RLS) and [document-library-contract.md](document-library-contract.md) (document references).

Every way a job enters TALOS (typed, a link, a CSV, the Chrome extension, Chat, the MCP
connector, an inbox update) produces the same **capture**, normalized by the same code and
checked against existing opportunities by the same duplicate rule. Manual entry and CSV need no
integration; no integration acts on the user's behalf. A change to §§1–6 is a new contract
version, made by its own branch.

## 1. The capture

```ts
interface Capture {
  employer: string;        // required, trimmed, 1–300 chars      → company
  role: string;            // required, trimmed, 1–300 chars      → position
  url: string;             // '' or http(s), ≤2,048                → posting_url
  description: string;     // verbatim, ≤200,000, '' for none      → job_description
  location: string;        // trimmed, ≤200, '' for none           → opportunity_details.location
  employmentType: string;  // trimmed, ≤100, '' for none           → opportunity_details.employment_type
  source: CaptureSource;   // manual | csv | extension | chat | mcp | inbox
  documentRef: DocumentRef | null; // 9G-05: a library version for this job, or null
}

type DocumentRef = { kind: 'document_version'; id: string }; // document_versions.id
```

`normalizeCapture(raw, source)` is the only way to make one: it returns `{ ok: true, capture }`
or `{ ok: false, field, error }` with the first problem, in profession-neutral words
("Organization is required.", "Role is required."). Paths keep their own *extra* fields (the
applied date and status, a reminder date, a note) outside the capture.

### 1.1 `documentRef` (9G-05)

A capture may name **the exact library version** meant for the job
([document-library-contract.md](document-library-contract.md) §1):

- **Shape.** `{ kind: 'document_version', id: <document_versions.id> }`, checked by
  `documentRefOf` inside `normalizeCapture`: absent is `null`; any other kind, a non-UUID id or a
  non-object refuses the capture (`field: 'documentRef'`, "That document isn't one from your
  library."). It is never dropped silently. The placeholder kinds `library_document` and
  `resume_pdf` of the first draft were never produced and are refused.
- **Linking.** Only after the job is saved, with `link_document_version` through
  `documentRefLink(ref, job)`: the job's own record id (application, else to-apply row; either
  resolves to the opportunity), use **submitted** once applied and **intended** while saved,
  unless the user chose. The snapshot is the database's (9C §1). Whether the version is the
  user's and live is the database's answer (`not_found`), never assumed by a path.
- **Separate from the job.** Linking is its own write with its own Undo. A failed link never
  undoes or blocks the job's save; the path says which jobs didn't get it.
- **Adds only.** Linking never removes a job's other documents. Replacing the one of a kind is
  the job page's question ("Replace or keep both?"). Linking a version already on the job changes
  nothing (or only its use).
- **Who fills it.** In v1 no capture path does (every one returns `null`); the job page's
  Documents section and the library's **Use for jobs** (one version to any number of selected
  jobs, `linkVersionToJobs`, one Undo) link existing jobs by the same rule.
- **Not a document reference:** the extension's resume hand-off (§6). Its PDF arrives as bytes
  after the save and lands in the job's Resume files (`application_resumes`, `attach_resume_pdf`),
  exactly as before; the library lists it under "Files already on your applications", from where it
  can be copied in.

| Path | Fields it fills | Saved by |
|---|---|---|
| Manual (Add opportunity) | all but `documentRef` (`null`) | `add_job` + `set_opportunity_details` (+ note) |
| Link | same sheet; the link is checked alone as soon as it's typed or pasted (`linkCheck`: saved form, exact matches), employer and role still typed; nothing is fetched from it | same |
| CSV | `employer`, `role`, `url` | `import_applications` |
| Extension capture | `employer`, `role`, `url`, `description`, `location`, `employmentType` (from 0.4.0) | `extension_*` + `set_opportunity_details` (tool `extension`) |
| Chat | `employer`, `role` (Chat asks for a role not named; no default) | `save_application` / `apply_application_reminder` / `add_application_reminder` |
| MCP | `employer`, `role` (a role not named is asked for, as in Chat; no default since the owner's 2026-12-25 decision) | `save_application` / `apply_application_reminder` |
| Inbox | `employer`, `role` (from the email, checked to appear in it; editable before Yes) | `apply_inbox_update` after a tap |

## 2. Normalization

- **Employer, role, location, employment type**: trimmed; otherwise stored exactly as given
  (inner spaces, case, accents kept). Blank employer or role refuses the capture.
- **URL**: trimmed; `''` is none; a bare `host.tld/…` (a phone's share sheet) gets `https://`;
  anything else must be `http://` or `https://` with no spaces, ≤2,048. `javascript:`, `mailto:`
  and similar are refused. The URL is stored as given (after the prefix): tracking parameters
  are **not** stripped, since some boards put the job id in the query.
- **Description**: never trimmed or rewritten. Over 200,000 characters refuses (the extension
  cuts page text at 50,000 before the user sees it).
- **Limits** are `CAPTURE_LIMITS`; the database enforces the same (`add_job`,
  `set_opportunity_details`, column checks) except the 300-character name limit, which only
  code enforces (a name that long is a paste error; see the audit's SQL for real data).

## 3. Duplicates

`findCaptureDuplicates(capture, candidates)` over every live application and every open to-apply
row (`loadDuplicateCandidates(db)`, paged, under RLS):

- **Exact match**: the same link after `comparableLink` (scheme, `www.`, `#fragment`, trailing
  `/` and host case ignored; path and query kept, case included). Strong: almost certainly the
  same posting.
- **Possible match**: the same employer **and** role after `comparableName` (Unicode NFKC,
  trimmed, runs of spaces collapsed, lower case). It may be a distinct opening (two "Registered
  Nurse" posts at one hospital), so it is a question, never an answer.
- A row that matches both is exact. Results: exact first, then applications before to-apply
  rows, then the order given.

Rules for every path:

1. A likely duplicate is **flagged** to the user with what it matches and how (exact / possible).
   It is never merged, overwritten or dropped without the user choosing to.
2. The user can always open the existing one. Whether they can save a second one is the path's
   existing rule, unchanged in v1: the sheet offers Save anyway (but `add_job` keeps refusing a
   second *open to-apply* row with the same name); CSV asks Skip all / Replace all for rows
   that match an application by employer+role (as `import_applications` matches them) and shows
   every other flag on its row; the extension answers "already saved" and never creates a second.
   Chat shows a warning card ("You may already have this one in Applications: …. Save another?")
   that saves only on a tap; MCP answers `needs_input` naming each match (status and applied day),
   and the receipt's `possible_duplicate_of` lists the ids the user said yes past; the inbox banner
   says "May already be tracked: …" before Yes. For Chat and MCP an application capture's to-apply
   match is not a duplicate: it's the entry the save checks off (as before). Chat's to-apply card
   flags a job already on the list (`add_application_reminder` still refuses an exact second one).
3. A failed duplicate read never saves silently: the sheet asks to try again, CSV waits, the
   extension refuses with "nothing was saved", Chat turns the card into a warning to tap through,
   MCP errors with nothing saved, and the inbox banner says it couldn't check.

## 4. Review before save, per path

| Path | Review |
|---|---|
| Manual / link | The form is the review; a link's exact matches show as soon as it's entered, and every flag appears again before the write. |
| CSV | The columns it takes (and the header names it recognizes) with an example to copy, download or paste; then every row shown with its error or flag, counts, the duplicate choice, then one Import. |
| Extension | Editable preview of every captured field; nothing is sent until a save button is pressed. An unsupported or unreadable page falls back to the URL with blank fields. |
| Chat | Deterministic checks first (normalizer, statuses, dates); a missing role is asked on the card; a confident, warning-free save goes through with Undo on its card, and any duplicate flag makes it a warning card that saves only on a tap. |
| MCP | `needs_input` with a `confirm_token` before every save; duplicates and closed to-apply entries are in that one question. |
| Inbox | A pending update the user confirms (**Yes**), corrects (**Edit**: what happened, and organization and role when it would add an application, through `normalizeCapture`; then back to the question) or dismisses (**No**); nothing changes before Yes. An email the model isn't sure of never becomes a proposal. |

## 5. Undo

Every capture is undoable by one action: the sheet's toast (`undo_actions` over every id), the
CSV import's toast (all rows), the extension's `action_id` (`extension_undo`, which also takes
back the location/employment type it saved, linked through `extension_capture_actions`), chat's
card, MCP `undo_last`, the inbox banner's toast (the status or new application and the callback,
together, through `undo_actions`).

## 6. What integrations may and may not do

| | May | May not |
|---|---|---|
| Extension | Read the active tab once, on click; prefill; save what the user approved; with **Attach resumes** on, attach the next PDF downloaded within 2 h of a save (§6.1) | Read pages in the background, read LinkedIn, scrape behind a login, add permissions, auto-apply, change a status by itself |
| Chat / MCP | Save what the user said, after their confirmation | Invent values not in the user's words, auto-apply, send messages |
| Inbox | Search and read Gmail after the user turned on Scan my inbox (Settings > Inbox; `opted_in_at`); propose an update from an email | Scan because Google is connected or the old default is on; change a status or create an application without a tap; act on an uncertain label; send, label, change or delete mail; keep scanning after Google is disconnected |
| All | — | Read journals or Season writing, put them in AI context, or require AI for manual/CSV/extension capture |

### 6.1 Extension resume hand-off (0.4.2)

- **Setting** `resumeWatch` in the extension's storage, chosen in its Options: `off` (default for a
  new install), `overleaf` (the 0.4.0 behavior), `any`. An install **updated** from before 0.4.2
  has no setting and is set to `overleaf` once (`modeOnInstall`), so it keeps attaching as it did.
- **Off** reads no download. **Overleaf** looks only at Overleaf PDFs (`overleafPdfUrl`, unchanged)
  and re-fetches them with the Overleaf sign-in. **Any** also takes a finished PDF download from
  any http(s) address and re-fetches it with `credentials: 'omit'` (no cookies to that site, no new
  permission: a site that doesn't allow it is refused by the browser). A PDF with no fetchable
  address (made in the page as `blob:`/`data:`, a `file:`) or a site that refuses is **not
  attached**: the notification says so with **Open in TALOS** (the job's page, where it can be
  attached by hand), and the job keeps waiting.
- **Unchanged:** 2-hour window from the save, one PDF per save (used up before sending), ≤5 MB,
  `%PDF-` checked on both sides, the same `POST /api/extension/resume?kind=&id=` request with the
  raw bytes, the same answers, Undo from the notification (`extension_undo`), the same stable ids
  (`row.kind`/`row.id`, `resumeTarget`). Server code is untouched, so 0.3.1 and 0.4.0 attach as
  before.
- Notification buttons store either the bare Undo action id (as before) or `{ open: <TALOS page> }`
  in session storage.

## 7. Versioning

- **Extension HTTP API and messages**: additions only. A new request field is optional and an
  old popup that doesn't send it gets today's behavior; a new response field is ignored by old
  popups (they switch on `status`). A change that can't be additive goes to a new path
  (`/api/extension/v2/…`) while v1 keeps answering. v1 adds: request `location`,
  `employment_type`; response `match: 'exact'|'possible'` on `exists`, `details:
  'saved'|'not_saved'` on a save that carried location or type.
- **Extension storage**: v1 adds `resumeWatch` (0.4.2); `base`, `token`, `resumeTarget` keep their
  shapes.
- **MCP tools**: names and arguments are kept; new arguments optional; receipts gain keys only.
  9G-05 changes no MCP tool; none reads job documents or the library (9C §8).
- **SQL**: functions old prod code calls keep their signatures (expand, then contract later).

## 8. Data and migrations

The capture itself needs **no migration**. 9G-04's `20261225120000_inbox_opt_in_review.sql` adds
`inbox_scan.opted_in_at` (nullable) and `set_inbox_scan(p_enabled)`, and opens `company`, `role`,
`kind`, `proposed_status` of the user's own pending inbox updates to Edit. Wave 1: Location and employment type go to the existing
`opportunity_details` (9B); the extension's link of that action to its capture uses the existing
`extension_capture_actions` insert grant. `extension_find_matches` stays in the database for prod's
current code but is no longer called by the app.

## 9. Ownership

| Wave | Owns |
|---|---|
| **9G-01/03/07** (this) | §§1–8, `lib/capture/**`, the manual, CSV and extension paths' use of it, extension extraction, the contract tests |
| **9G-02** | Extension setup from Recruiting/Settings; link capture and manual entry polish without integrations |
| **9G-04** | Chat and inbox through `normalizeCapture` + `findCaptureDuplicates`, their review screens, removing the "SWE" role default (MCP too, after the owner's decision), neutral inbox query |
| **9G-05** | §1.1 `documentRef`, §6.1 the extension's resume hand-off, the library's Use for jobs |
| **9G-06** | No-AI mode, budgets, scoped tokens, RLS across all of the above |

## 10. Touched in wave 1

- `lib/capture/` (new): `Capture`, `CaptureSource`, `CAPTURE_LIMITS`, `CAPTURE_CONTRACT_VERSION`,
  `normalizeCapture`, `captureLink` (was `lib/jobLink.ts`), `comparableName`, `comparableLink`,
  `findCaptureDuplicates` + `DuplicateCandidate` + `loadDuplicateCandidates(db)` (were
  `lib/recruiting/findDuplicateOpportunities.ts` / `loadDuplicateCandidates.ts`), `newOpportunityOf`.
- Manual: `components/NewJobSheet.tsx` (normalizer, finder, exact vs possible wording),
  `lib/addJobArgs.ts`; `components/resume/JobDetailsSheet.tsx` uses `captureLink`.
- CSV: `lib/applicationsImport.ts` (normalizer per row, a bare link now gets `https://`, a
  `duplicate` flag per row beside the Skip/Replace key), `lib/applicationsImportData.ts`
  (`existing()` reads candidates), `lib/importRowArgs.ts`, `lib/importDuplicateText.ts`,
  `components/ApplicationsImport.tsx`, `.import-flag` in `app/globals.css`.
- Extension server: `lib/extension/capture.ts` (`validateCapture` through the normalizer,
  `findMatches` through the finder instead of `extension_find_matches`, `match`, `details`,
  `saveToApplyArgs`, `withDetails`).
- Extension 0.4.0: `extract.js` (`postingFromJsonLd`, `postingText`, location, employment type,
  the posting's description when ≥200 characters), `popup.{html,js,css}`, `manifest.json`
  version. No permission changes.
- Tests: `tests/unit/captureContract.test.ts` (new), `findCaptureDuplicates.test.ts` (moved),
  `extensionServer.test.ts`, `extension.test.ts`, `applicationsImport.test.ts`, `jobFlow.test.ts`.

## 11. Touched in wave 2: 9G-05 (attach)

- `lib/capture/`: `DocumentRef` (now `document_version` only), `documentRefOf` (new),
  `documentRefLink` (new), `normalizeCapture` (accepts and checks `documentRef`).
- `lib/documents/`: `AttachJob`, `attachJobsFrom`, `attachJobRows`, `loadAttachJobs`,
  `linkVersionToJobs` (new); `versionActions` gains `use-for-jobs` (not on archived versions).
- `components/documents/library/`: `UseForJobsSheet` (new), `VersionItem` (Use for jobs button),
  `DocumentPage`, `library.module.css`.
- Extension 0.4.2: `resumeWatch.js` (`RESUME_MODES`, `resumeMode`, `modeOnInstall`,
  `resumeSource`, `resumeNote`, `jobPageUrl`, `notificationAction`), `background.js`,
  `options.{html,js}` (Attach resumes), `popup.js` (note per setting), `manifest.json` (version,
  description). No permission changes.
- No migration, no server or MCP change.
- Tests: `captureContract.test.ts` (document references; the resume request from 0.3.1/0.4.0/0.4.2),
  `extensionResume.test.ts` (the setting), `extension.test.ts` (what the worker fetches, cookies),
  `documentLibraryScreen.test.ts` (jobs offered, actions).

## 12. Touched in wave 2: 9G-02 (setup without integrations)

No contract rule changed; the link path and setup got their own surfaces.

- Link: `lib/capture/linkCheck.ts` (the link alone through `captureLink` and
  `findCaptureDuplicates`, exact matches only, null candidates give none); `NewJobSheet` shows the
  saved form and matches under Link before employer and role are typed. The save still runs the
  full check.
- CSV: `lib/importExampleCsv.ts` (example for any profession, using the person's Applied name);
  `ApplicationsImport` explains the columns and the header names `guessImportColumns` reads.
- Extension setup (no extension change of its own): Settings > Chrome add-on says what it does
  and doesn't do, downloads the add-on (`/api/extension-package`, session required, zip of
  `extension/` built per request by `extensionPackage`/`zipStored`), and says when the page's
  address isn't one the add-on answers (`CONNECTABLE_ORIGINS`, kept equal to the manifest and
  `settings.js`). The Applications banner became a quiet "Save from Chrome" link beside Add
  opportunity, on computers with no live token. Revoked tokens are refused at the route (tested).

## 13. Touched in wave 2 (9G-04: Chat, MCP, inbox)

- Shared: `lib/capture/readCaptureDuplicates.ts` (load + find in one step, null on a failed read).
- Chat (`lib/agent/tools/recruiting/`): `add_application` and `plan_application` check employer and role
  with `normalizeCapture` (at check, fill and commit), flag duplicates with the finder, and ask for
  a role instead of defaulting to "SWE"; neutral examples. AI off: the Quick log card for
  Applications says Chat can't read job details and the rest of Recruiting works.
- MCP (`lib/connector/recruiting.ts`): `add_application` through the normalizer (a 301-character
  name is `refused`/`bad_input`) and the finder (same employer and role on any day asks, was
  same-day only); receipt adds `possible_duplicate_of`. Names, arguments and other keys unchanged.
  Since the owner's decision (2026-12-25), a missing or blank `position` returns `needs_input`
  ("Which role did you apply for at …?") and writes nothing; `DEFAULT_POSITION` is gone. `position`
  stays out of the schema's `required` list so older clients that omit it get the question, not an
  error; its description says it is needed.
- Inbox: neutral Gmail query and classifier wording (`lib/inbox.ts`, `lib/agent/inbox.ts`; no
  vendor names, "assessment"), a `sure` flag (unsure → no proposal), `MODEL` in its own file so
  the inbox reaches no chat code; `scanInbox` needs `opted_in_at`; Google disconnect turns the scan
  off; banner Edit (`lib/inboxEdit.ts`), duplicate line (`lib/inboxDuplicateText.ts`,
  `lib/readInbox.ts`), one Undo; Settings > Inbox explicit switch and plain AI-off text.
- Tests: `captureContract.test.ts` (Chat/MCP/inbox same job, same flag, never merged, failed read,
  journal/Season walk and the inbox's exact prompt), `agent`, `connectorSlice3`, `inbox`,
  `readInbox`, `spendCap`; `scripts/check-inbox-opt-in.mjs` (PGlite).

