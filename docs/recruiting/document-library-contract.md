# Document library contract (9C)

**SQL** `supabase/migrations/20261223170000_document_library.sql`. **TypeScript** `lib/documents/`.
**Checks** `scripts/check-document-library.mjs` (PGlite), `tests/db/document_library.sql` (prod,
after the migration ships), `tests/unit/documentLibrary.test.ts`.

Builds on the [opportunity contract](opportunity-contract.md) (§4 IDs, §8 scoping). That file
labels Documents "9D"; in the current plan **Documents is 9C**, and 9D is advanced resume
sources (the LaTeX builder, Bullet Bank, templates).

The default path: **Upload document → name/version it → choose it on an application.** No
LaTeX, AI, Overleaf or extension involved.

## 1. Model

| Table | What it is |
|---|---|
| `documents` | A user-named library item: `kind`, `name`, a **working copy** (`current_version_id`), `archived_at`, `deleted_at`. |
| `document_versions` | One **immutable** version of a document: a file in the `documents` bucket, or a link. |
| `opportunity_documents` | An application's (opportunity's) reference to the exact version intended or submitted, with a **snapshot** of what the user saw when linking. |

Nothing existing changed: no column on `applications`, `application_reminders`,
`application_resumes` or `job_attachments`; no backfill; no file moved.
`applications.resume_name` is not used (and must not be brought back): "which document was
used" is `opportunity_documents`.

### `documents`

| Column | Type | Rule |
|---|---|---|
| `id` | uuid | With a file, the app chooses it (it's the upload's folder). |
| `user_id` | uuid | `default_user_id()`, RLS `owner_all`. |
| `kind` | text | `resume`, `cv`, `cover_letter`, `portfolio`, `other` (`DOCUMENT_KINDS` lists them with labels, in picker order). |
| `name` | text | The user's label, trimmed, non-blank, ≤200. |
| `current_version_id` | uuid null | The working copy: a version **of this document** (composite FK). Null = none. |
| `archived_at`, `deleted_at` | timestamptz null | Archived = hidden from pickers, still listed under Archived. Removed = soft-deleted. |
| `created_at`, `updated_at` | timestamptz | `updated_at` moves on every change, the library's sort key. |

### `document_versions`

| Column | Rule |
|---|---|
| `document_id` | The document it belongs to. **Immutable.** |
| `format` | `file` or `link`. **Immutable.** |
| `source` | `upload`, `link`, `duplicate`, `legacy_copy`; `builder` is allowed for 9D and nothing in 9C writes it. **Immutable.** |
| `label` | The user's version label ("Fall 2026", "v3 – nursing"), optional (null), ≤200. **Editable.** |
| `file_path` | `{user_id}/{document_id it was uploaded to}/{uuid}`. A duplicate shares its original's object, so its path may name another document's folder. Must start with the row's `user_id`. **Immutable.** |
| `file_name`, `file_type`, `file_bytes` | Original name (download name); type and size as **Storage recorded them** (never the caller's). **Immutable.** |
| `url` | Link: `http(s)://…`, no spaces, ≤2,048. **Immutable.** |
| `duplicated_from_id` | Set exactly when `source = 'duplicate'`. **Immutable.** |
| `copied_from_table`, `copied_from_id` | `application_resumes` / `job_attachments` row it was copied from, exactly when `source = 'legacy_copy'`. **Immutable.** |
| `archived_at`, `deleted_at`, `updated_at` | The only other columns that change. |

**Immutability is enforced in SQL** by the trigger `document_versions_guard`: any update that
changes a content column (all marked Immutable, plus `created_at`, `user_id`) raises 23514,
also for a direct `update` through PostgREST. Undo rewrites whole rows with the same values,
which passes. "Editing" a document's content means adding a new version.

### `opportunity_documents`

| Column | Rule |
|---|---|
| `opportunity_id` | Contract §4: `opportunity_id(<application or to-apply id>)` at insert, read back through `opportunity_id(stored)`. Applying needs no move. |
| `version_id`, `document_id` | The version linked and its document. |
| `use` | `intended` or `submitted`; `submitted_at` is set exactly when submitted. |
| Snapshot: `document_name`, `document_kind`, `version_label`, `format`, `file_path`, `file_name`, `file_type`, `file_bytes`, `url` | Taken **by the insert trigger** `opportunity_documents_guard` from the version and its document as they are at that moment; whatever an insert supplies is overwritten. |
| `deleted_at` | Unlink is soft. |

Everything but `use`, `submitted_at`, `updated_at`, `deleted_at` is immutable (same trigger,
23514).

### Working copy vs linked version

- The **working copy** is a property of the document: what a picker offers first, the one the
  library shows as current. It changes (a new upload becomes it by default; the user can pick
  another; archiving or removing it clears it).
- A **linked version** is a property of an application: the exact version it intended or
  submitted. It never follows the working copy. Changing the working copy, renaming the
  document, relabelling, archiving or removing the version never changes an application's link
  or what it shows.

### Snapshot rule

A job shows its documents from the link's snapshot fields only (`OpportunityDocument`:
`documentName`, `versionLabel`, `fileName`, …), never by joining to the library's current row.
The file stays openable: `file_path` is in the snapshot, the object is never deleted (no
purge, no delete policy) and the read policy is by folder, so a removed or archived version's
file still signs.

## 2. Storage

- Bucket `documents`, **private**, `file_size_limit` 10 MB, `allowed_mime_types` =
  `job_attachment_types()` (one list; `lib/jobAttachments.ts` `ATTACHMENT_TYPES` mirrors it):
  PDF, JPEG/PNG/GIF/WebP/HEIC/HEIF, Word (.doc/.docx), Pages, ODT, RTF, text, Markdown, CSV. No
  HTML, no SVG.
- Path `{user_id}/{document_id}/{uuid}` (`documentFilePath`). No user-chosen name in it.
- Policies: `documents_insert` (caller's folder, exactly that shape) and `documents_read`
  (caller's folder). **No update, no delete policy**: files are never replaced or deleted in
  9C, so Undo always finds them. It's a separate bucket so the job-attachments purge (stray
  uploads over a day old) never sees library files.
- Open/download only through 60-second signed links (`documentFileUrl`).
- Account deletion: `account_storage_paths` lists every object under `{user_id}/` in any
  bucket, so library files are deleted with the account (no change needed).

## 3. Write functions (SQL)

All are security invoker (RLS applies), log one `public.actions` row per row changed, and
return jsonb:

- `{ status: 'saved', row, action_id, action_ids? }`. `action_id` null = nothing changed (no
  action). When a write changes several rows, `action_ids` lists every action **in the order
  written** and `action_id` is **the last**. Undo them newest first:
  `undo_actions(reverse(action_ids), action_id)` (`announceDocumentWrite` does).
- `{ status: 'not_found' }`: no such row the caller can see. This is also the cross-user guard.
- `{ status: 'invalid', detail }`: `detail` is a sentence to show.

Every function takes an optional trailing `p_tool text default 'manual'`.

| Function | Does | Row | Actions | invalid when |
|---|---|---|---|---|
| `create_document(p_kind, p_name, p_document_id?, p_path?, p_file_name?, p_url?, p_from_version_id?, p_label?, p_copied_from_table?, p_copied_from_id?)` | New document; with one of `p_path` / `p_url` / `p_from_version_id`, its first version too, which becomes the working copy. Also returns `version` (or null). A retry with the same `p_document_id` of a live document returns it, no action. A failed first version leaves no document. | document | 1 (no version) or 3 (insert doc, insert version, set working copy) | bad kind; blank/long name; more than one source; `p_path` without `p_document_id`; long label; removed or foreign `p_document_id`; any `add_document_version` reason |
| `add_document_version(p_document_id, p_path?, p_file_name?, p_url?, p_from_version_id?, p_label?, p_make_current default true, p_copied_from_table?, p_copied_from_id?)` | New version of a live document from exactly one of: an uploaded file (path `{caller}/{p_document_id}/{uuid}`, object must exist in `documents` with an allowed type and 1 B–10 MB, read from Storage); a link; a duplicate of a live version of a live document (any of the caller's, same content, **shares the stored object**, label defaults to the original's). `p_copied_from_*` with a file marks a legacy copy (the source row must be the caller's, live, not purged, a file). Retry with the same path: saved, no action. Also returns `document`. | version | 1, or 2 with `p_make_current` (version, then document) | no/several sources; bad path; not uploaded; type; size; not a web link; link >2,048; label >200; path already used by another version; bad source table |
| `update_document(p_document_id, p_name?, p_kind?)` | Rename and/or change kind; null keeps it. | document | 0–1 | blank/long name; bad kind |
| `set_document_working_copy(p_document_id, p_version_id)` | Working copy = that live version of this document; null clears. | document | 0–1 | version archived ("Unarchive that version first.") |
| `set_document_version_label(p_version_id, p_label)` | Label; blank clears. Archived versions too. | version | 0–1 | >200 |
| `archive_document(p_document_id, p_archived default true)` | Archive / unarchive. Versions and links untouched. | document | 0–1 | — |
| `remove_document(p_document_id)` | Soft delete. Versions stay (hidden with it), files stay, links stay. | document | 1 | — |
| `change_document_version(p_version_id, p_change)` | `p_change` ∈ `archive`, `unarchive`, `remove` (soft). Archiving/removing the working copy clears it first. Links stay. Also returns `document`. | version | 1, or 2 when it cleared the working copy (document, then version) | bad `p_change` |
| `link_document_version(p_record_id, p_version_id, p_use default 'intended')` | Links a live version of a live document (archived is fine) to the opportunity of any application or to-apply id; snapshot taken now. Already linked live to that opportunity: same row, use changed if different (else no action). | link | 0–1 | bad use |
| `set_opportunity_document_use(p_id, p_use)` | `submitted` (sets `submitted_at`) or back to `intended`. | link | 0–1 | bad use |
| `unlink_opportunity_document(p_id)` | Soft delete of the link. | link | 1 | — |

`not_found` in every function: an id that isn't the caller's, a removed document/version/link,
an opportunity id that doesn't resolve for the caller, a duplicate source that's removed, a
legacy source that isn't the caller's live file.

## 4. Reads (SQL)

| Function | Returns |
|---|---|
| `list_opportunity_documents(p_record_id)` | `setof opportunity_documents`: live links of that record's opportunity, oldest first. Works with either the application id or the to-apply id, before and after applying and after Undo of applying. Another user's id → empty. |
| `list_legacy_document_files()` | One row per live, unpurged resume PDF (`application_resumes.pdf_path`) and job attachment file (`job_attachments` kind `file`) on a live application or open to-apply item (including a file applying moved onto an application later removed, as the job page shows it): `source_table, source_id, bucket, path, file_name, file_type, file_bytes, created_at, opportunity_id, application_id, to_apply_id, company, position, copied_version_id` (a live version already copied from it). Read-only. |
| `document_path_state(p_path)` | `'live' | 'removed' | 'none'`: whether an upload path is recorded (upload again only for `none`). |

The library itself is read straight from `documents` and `document_versions` (RLS).

## 5. TypeScript (`lib/documents/`, one export per file)

Types (`LibraryDocument.ts`): `DocumentKind`, `DocumentUse`, `DocumentVersion`,
`LibraryDocument` (`{ id, kind, name, workingCopy, versions, archived, created, updated }`),
`OpportunityDocument` (the snapshot), `LegacyDocumentFile`. `DocumentLoad<T>` =
`{ status: 'ready', data } | { status: 'unavailable' } | { status: 'not_found' } | { status: 'failed', reason }`.
`unavailable` = the migration isn't on this database yet: hide the feature, don't fail the
screen. `reason` names a table or function, never a document.

**Loaders** (client; each takes an optional Supabase client last):

| Function | Data |
|---|---|
| `loadDocumentLibrary()` | `LibraryDocument[]`: every document not removed (archived flagged), live versions newest first, most recently changed first. A working copy pointing at a non-live version reads as `null`. |
| `loadDocumentHistory(documentId)` | `{ document: LibraryDocument, usedBy: Record<versionId, OpportunityDocument[]> }`; `not_found` when removed or not the caller's. |
| `loadOpportunityDocuments(recordId)` | `OpportunityDocument[]` for a job page (application or to-apply id). |
| `loadLegacyDocumentFiles()` | `LegacyDocumentFile[]` for "Files already on your applications". |

**Writes** (`documentsApi`, client). Each returns `DocumentWrite` =
`{ status: 'saved', row, documentId, versionId, actionId, actionIds } | { status: 'not_found' } | { status: 'invalid', detail } | { status: 'unavailable' } | { status: 'failed' }`,
without a toast. Show one with `announceDocumentWrite(text, saved)` (Undo reverts every row of
the write, newest first), then reload (the writes don't call `dataChanged`; Undo does).

| Method | SQL |
|---|---|
| `createWithFile({ kind, name, label? }, file, uploadedPath)` → `DocumentUpload` | upload + `create_document` |
| `addFile(documentId, file, { label?, makeCurrent? }, uploadedPath)` → `DocumentUpload` | upload + `add_document_version` |
| `copyLegacyFile(legacy, { kind, name } \| { documentId, makeCurrent? }, uploadedPath)` → `DocumentUpload` | download from its bucket, upload, `create_document` / `add_document_version` with `p_copied_from_*` |
| `pathState(path)` | `document_path_state` |
| `create({ kind, name, url?, label? })` | `create_document` (no version, or a link) |
| `addLink(documentId, text, { label?, makeCurrent? })` | `add_document_version` (link) |
| `duplicate(version, { kind, name, label? } \| { documentId, label?, makeCurrent? })` | `create_document` / `add_document_version` with `p_from_version_id` |
| `update(documentId, { name?, kind? })` | `update_document` |
| `setWorkingCopy(documentId, versionId \| null)` | `set_document_working_copy` |
| `setVersionLabel(versionId, label)` | `set_document_version_label` |
| `archiveDocument(documentId, archived)` / `removeDocument(documentId)` | `archive_document` / `remove_document` |
| `archiveVersion(versionId, archived)` / `removeVersion(versionId)` | `change_document_version` |
| `link(recordId, versionId, use?)` / `setUse(linkId, use)` / `unlink(linkId)` | `link_document_version` / `set_opportunity_document_use` / `unlink_opportunity_document` |

`DocumentUpload` = `{ status: 'saved', write } | { status: 'refused', reason } | { status: 'failed', path }`.
On `failed` keep `path` and pass it back as `uploadedPath` on Retry: the file isn't uploaded
again (same as job attachments). `refused` comes from `checkDocumentFile` before any upload,
from Storage's own size/type refusal, or from an `invalid` the database returned.

**Pure helpers**: `checkDocumentFile(file)` (type by MIME, else by extension for phones that
send none; empty; >10 MB; reuses `lib/jobAttachments.ts`), `checkDocumentLink(text)`
(`normalizeLink` + ≤2,048), `documentFilePath(user, document, file)`, `documentSnapshot(doc,
version)` (the trigger's snapshot, for showing a link before the write returns),
`libraryFrom`, `documentVersionFrom`, `opportunityDocumentFrom`, `legacyDocumentFileFrom`,
`parseDocumentWrite`, `DOCUMENT_KINDS`.

**Open / download**: `documentFileUrl({ path, fileName, fileType, bucket? }, { download? })` →
`{ url, opens: 'preview' | 'download' } | null`. `opensInBrowser` decides preview (PDF, images
but HEIC, text) vs download; downloads use the original file name. `bucket` is `resumes` or
`job-attachments` for a legacy file. Works for archived/removed versions and for a link's
snapshot path.

## 6. Legacy files

Resume PDFs (`application_resumes`, bucket `resumes`) and job attachment files
(`job_attachments`, bucket `job-attachments`) keep their rows, paths, buckets and links
exactly. The library lists them read-only (`loadLegacyDocumentFiles`) and can copy one in
(`copyLegacyFile`): a new version with `source = 'legacy_copy'` and `copied_from_*` pointing at
the original, whose row and file are untouched. `copiedVersionId` tells the screen it's
already in the library. LaTeX-only resume snapshots (no PDF) aren't files and aren't listed.

## 7. Undo

`documents`, `document_versions` and `opportunity_documents` are in `undoable_table()`. Every
write above is undoable, multi-row writes as one (`action_ids`). Undo of an insert soft-deletes
it; Undo of a removal restores it. An Undo of only one step of a multi-row write (e.g. from
History) can leave a working copy pointing at a removed version: loaders read that as no
working copy. Action descriptions name kinds only ("library document", "document version",
"job's document"), never a name, label or file name.

## 8. Privacy and scoping

- Every row has `user_id` and `owner_all` RLS; writes are security invoker. Insert triggers
  refuse a version whose document, or a link whose version or opportunity, isn't the caller's
  (foreign keys alone skip RLS), and `file_path` must start with the row's `user_id`.
- Storage: insert and read only in the caller's folder; no update or delete.
- No chat tool, MCP tool, review packet, weekly email or AI path reads the library (a unit test
  checks those folders don't name it). Errors name ids and tables only.
- Download backup includes the three tables (the user's own data).

## 9. What wave 2 may and may not change

**`9c-library-screen`** (library entry in Recruiting; upload with a name; versions; working
copy; duplicate; archive; preview/download; legacy files; mobile upload) and
**`9c-job-documents`** (job page: choose the intended/submitted version per document type,
upload from there, show exactly which version was used, keep `job_attachments` working) may:

- add screens, components, hooks and pure helpers that call the loaders, `documentsApi` and
  `documentFileUrl` above;
- add new TS files under `lib/documents/` (one export per file) and new pure helpers;
- add a new migration with **new** read functions or new tables if a screen needs one, keyed
  as here.

They may not:

- change this migration, the three tables' columns, the triggers, the bucket or its policies
  (a change is a new migration and a contract update, by its own branch);
- update a version's content, or show a job's documents from the library's current names
  instead of the snapshot;
- delete Storage objects in `documents` or add a purge (out of 9C);
- move, rewrite or delete `application_resumes` / `job_attachments` rows or files, or change
  the per-application `job_attachments` feature (9B's job page owns it);
- reintroduce `applications.resume_name`;
- expose the library to chat, MCP, the review packet, the weekly email or any AI path;
- change `lib/opportunity/**` or the opportunity contract §§1–8.

"Per document type" on the job page is a screen rule: the data allows several links per
opportunity, of any kinds; replacing the intended resume is `unlink` + `link` (two toasts) or
`link` of the new one first.

## 10. Rollout

**Risk categories** (CLAUDE.md): new tables, a new bucket with policies on that bucket only,
and the routine `undoable_table()` redefinition (category 1, copied from
`20261223150000_opportunity_details.sql` plus the three tables). No RLS change on existing
tables, no backfill, no cron, no provisioning, no constraint/drop/rename on existing objects,
no owner gate. Prod's current code is unaffected: nothing existing reads the new objects.

**Order**: after `20261223150000`. It must reach **staging before wave 2's screens can be tried
there** (locally, a screen against a database without it gets `unavailable`).

**Rollback** (fix-forward): re-create `undoable_table()` without the three tables only after no
code writes them; drop the functions; leave the tables and the bucket (soft-delete only; they
hold user documents).

**Not done (follow-ups)**: an export of the library (`lib/exports/`), if wanted; any purge of
removed versions' files.
