# 9D-01 — Resume tools audit (as of prestaging 61f0236, 2026-12-24)

Read from the code and migrations, not from summaries. "Can overwrite" below means a write that
replaces something the user had (bank text, a base, a saved snapshot) without a new copy. Every
write named here logs an `actions` row, so Undo can take it back; the question is what a write
replaces, not whether it is reversible. Fixing these is `9d-editor`'s job; this audit only marks them.

## 1. Screens and routes

| Route | Component | What it is |
|---|---|---|
| `/tabs/resume` (`?template=<id>`) | `ResumeTab section="base"` → `BaseBuilder` → `Builder` (owner `{kind:'base'}`) | **Resume Base**: the builder open on one template's base resume. No snapshot is saved; Copy LaTeX only copies. Save as base (`UseAsBase`) writes the template's base. Legacy `?tab=`/`?section=` redirect to the screens below (`lib/legacyHref`). |
| `/tabs/resume/bank` | `ResumeBank part="bank"` | **Bullet Bank**: entries grouped Experience / Projects / Education, each with bullets; skill lines; bullet search. Edit/remove everything; tags toggled with `TagToggles` (fixed SWE, AI/ML). |
| `/tabs/resume/templates` | `ResumeBank part="templates"` | **Templates**: per template, name, preamble, header, skills opening, section order (reorder only: no add/remove of a title), base summary + link to Base, Add template (copy of one). No remove. |
| `/tabs/resume/files` | `FilesAndPrompt` | **Files & prompt**: Copy as prompt wording (`PromptEditor`), each template's `base_text` as an editable plain-text box, Download all resume PDFs, Purge removed files (`ResumeArchive`). |
| `/tabs/applications/[id]/resume` | `ResumeBuilder kind="application"` → `Builder` | **Tailor resume** for an application (laptop layout). Copy LaTeX saves a snapshot. |
| `/tabs/applications/to-apply/[id]/resume` | `ResumeBuilder kind="reminder"` | The same for a to-apply item; Mark applied carries its local drafts to the application (`carryReminderDrafts`). |
| job page (`/tabs/applications/[id]`, `/tabs/applications/to-apply/[id]`) | `JobPage` → `ResumeToolsSection` (folded: Tailor resume link, `CopyPrompt`), `ResumeFiles` (PDF list, attach, View .tex via `TexView`) | Entry points per job. |
| `/settings/resumes` | page | Links only, to the four Resume screens. |
| `/tabs/applications/resume-bank` | page | Redirect to `/tabs/resume/bank`. |
| `POST /api/extension/resume?kind=&id=` | `lib/extension/resume.ts` `runResumeAttach` | Chrome extension: a PDF downloaded from Overleaf after a capture, uploaded to `resumes/{user}/{job}/{uuid}.pdf` then `attach_resume_pdf` (tool `extension`). |
| `scripts/import-resume.mts` | `lib/resumeImport.ts`, `lib/resumeTex/merge.ts` | Owner's one-time import: `--swe` and `--aiml` .tex files → `import_resume_bank`. |

`lib/recruiting/hasResumeTemplates.ts` decides whether the Recruiting screens offer tailoring (any
live template).

## 2. Tables and columns

All user-owned since `20261211100000_user_ownership` (`user_id` default `default_user_id()`,
RLS `user_id = auth.uid()`, every unique index led by `user_id`). No DELETE grant; soft delete.

**`resume_templates`** (a "template" in code = a "base" in 9D): `id`, `name` (unique per user among
live, any case), `base_text` (plain text for Copy as prompt; no contact details), `preamble_tex`,
`header_tex` (contact block), `skills_open_tex` ('' = default opening), `section_order text[]`
(section titles as written; default `{education,experience,projects,skills}`), `base_selection jsonb`
(`{"entries":[{"entry_id","bullet_ids":[]}],"skill_lines":[]}`, ids into the shared bank),
`line_fit jsonb` (`{min,max}` points), `created_at`, `updated_at`, `deleted_at`, `user_id`.
Slice 1 seeded `SWE` and `AI/ML` rows for the owner only; `provision_user` creates none, so a new
user has no template until they add one (and today there is no UI to add one from nothing:
Add template needs a source).

**`resume_entries`**: `kind` CHECK `in ('experience','project','education')`, `title`, `org`, `tech`
(project's tech line; SWE wording), `dates_text` (en dash stored), `url` (TeX-ready), `raw_tex`
(education block, verbatim), `tags text[]` CHECK `<@ {swe,aiml}`. Unique live key
`(user_id, kind, lower(org), lower(title), dates_text)`.

**`resume_bullets`**: `entry_id`, `body`, `format` (`plain`|`latex`), `tags` CHECK `<@ {swe,aiml}`,
`source` (`import`|`bank`|`manual`). Unique live `(user_id, entry_id, format, md5(norm(body)))`.
FTS index on body.

**`resume_skill_lines`**: `category`, `body`, `tags` CHECK `<@ {swe,aiml}`. Unique live
`(user_id, md5(lower(category) || chr(31) || norm(body)))`.

**`application_resumes`**: one row per resume kept with a job: exactly one of `application_id` /
`reminder_id` (`one_parent`); a PDF (`pdf_path`, `pdf_name`, `pdf_bytes`, `pdf_purged_at`) or a LaTeX
snapshot (`template_id`, `selection` frozen copy, `tex`, `tex_hash`). `has_content` requires one.
Live dedupe on `(application_id, tex_hash)` and `(reminder_id, tex_hash)`.

**`settings.resume_prompt`**: the Copy as prompt wording (null = starter in `lib/resume.ts`).

## 3. Write functions (all security invoker, all log `actions`, all return `{status,row,action_id}`)

| Function | Writes | Replaces? |
|---|---|---|
| `add_resume_entry(kind,title,org,tech,dates,url,raw,tags)` | new entry | no; same key → `exists` |
| `update_resume_entry(id, …, tags)` | every field but kind | **yes, the bank entry in place** (all bases and every draft that reads its live fields change) |
| `delete_resume_entry(id)` | soft delete | hides its bullets with it |
| `save_bullet_to_bank(entry,body,format,tags,source)` | new bullet only | never overwrites; same text → `exists` |
| `update_resume_bullet(id,body,format,tags)` | bank bullet in place | **yes, the bank text** — every base naming that id now renders the new text; snapshots don't (frozen) |
| `delete_resume_bullet(id)` | soft delete | a base naming it silently drops it (`draftFromBase` skips missing ids) |
| `add_skill_line` / `update_skill_line` / `delete_skill_line` | as bullets | `update_skill_line` **overwrites in place** |
| `update_resume_template(id, name?, preamble?, header?, section_order?, base_selection?, base_text?, tool, skills_open?)` | the template; null args keep a field | **yes, the base**: `base_selection` and `base_text` are replaced whole |
| `set_template_base_text(id,text)` | `base_text` only | **yes**, and independently of `base_selection`, so the prompt text can drift from the LaTeX base |
| `add_resume_template(source,name)` | copy of a live template | no (new row; shares bank rows by id) |
| `set_resume_template_line_fit(id, json)` | `line_fit` | replaces calibration |
| `save_resume_snapshot(app,rem,template,selection,tex,hash)` | new `application_resumes` row | **never overwrites**; same hash already listed for the job → `exists` (no new row) |
| `attach_resume_pdf(app,rem,path)` | new PDF row; name `ritvik_mahapatra_resume_MM_DD_YYYY_<company>[_N].pdf` | no (owner's name is hard-coded in `resume_pdf_name`; universal-name fix is outside 9D-02) |
| `remove_resume_file(id)` | soft delete | — |
| `begin_resume_purge(rows, orphans)` | marks rows purged; app then deletes files | **one-way**: a purged file can't be restored (`keep_resume_purged`) |
| `set_resume_prompt(text, tool, if_current)` | settings | replaces wording; Undo via `p_if_current` |
| `set_job_description` / `set_reminder_job_description` | job description | replaces text |
| `import_resume_bank(payload)` | entries, bullets, skill lines, templates | **can overwrite** an entry's fields and a template's preamble/header/section order/base selection/base text (by name match), adds tags (never removes) |
| `close_apply_reminders` (trigger) | moves a to-apply item's resume rows onto the new application; a duplicate-hash live snapshot is soft-deleted in the move | moves, never rewrites `tex`/`selection` |

Readers: `list_resume_files`, `list_resume_pdfs`, `search_resume_bullets`, `search_job_descriptions`,
`resume_purge_status`, `resume_path_state`.

## 4. Base → draft → snapshot today

1. **Base.** A template's `base_selection` lists bank ids in order. `draftFromBase()`
   (`lib/resumeBuilder.ts`) resolves them against the live bank: entries keep their live fields,
   bullets and skill lines take the bank's current text (an id the bank no longer has is skipped
   silently). Each bullet remembers `origin` (the base's text) for Reset to base.
2. **Draft.** Lives in `localStorage` only: `talos.resumeDraft:<application|reminder>:<id>:<templateId>`
   per job, `talos.resumeBaseDraft:<templateId>` for the Base screen; last picked template under
   `talos.resumeBuilderBase:…`. Never on the server. A job's builder always keeps its own draft; the
   Base screen stores one only once edited, otherwise it follows the saved base. Drafts don't
   survive another device or clearing the browser; sign-out clears them (`lib/account`).
   Entry fields always come from the **live** bank row (`liveFields`), so editing an entry in the
   bank changes every open draft's heading.
3. **Save to bank** (from a draft bullet or skill line) inserts a new bank row; the draft bullet
   then points at it.
4. **Copy LaTeX** (job): `toSelection()` freezes the draft (entry fields, exact bullet text/format,
   skill lines, section order); `generate()` builds the .tex from it and the template's preamble,
   header, skills opening; the clipboard gets the text; `save_resume_snapshot` stores `selection`,
   `tex`, `tex_hash` (SHA-256 checked server-side) and `template_id`. The same LaTeX again is
   `exists`. Blocked while `copyLatexBlockers()` reports anything (unbalanced raw bullet, unsafe
   link, an entry whose kind has no section) or the template has no preamble.
5. **Snapshot.** `application_resumes.selection`/`tex` are written once and never updated by any
   function (only `deleted_at`, the parent move on applying, and purge marks). Changing the bank,
   base or template later never changes a saved snapshot. View .tex reads `tex` back
   (`snapshotTex`). A removed template (none can be removed today) would keep its snapshots:
   `save_resume_snapshot` checks `template_id` exists, deleted or not.

## 5. "Use as base" / Save as base

`UseAsBase` (button in the Base screen, "Save as base") re-reads the bank, builds a proposal with
`baseFromDraft()` (bank ids only; a bullet or skill line whose text isn't in the bank, a removed
entry, or an entry whose kind has no section are **left out** and listed), refuses if the new base
would block Copy LaTeX, asks to confirm, then `update_resume_template(base_selection, base_text)`
where `base_text = toPlainText(selection)`. **Overwrites the template's base and its prompt text
in place** (Undo restores). There is no "save as a new base". `LatestTailorDraft` on the Templates
card offers the newest job draft on this device as a starting point (Start from it), which
replaces the Base screen's unsaved draft after a confirm.

## 6. Copy as prompt

`CopyPrompt` (job page) fills `settings.resume_prompt` (or the starter) with
`{{job_description}}` (the job's), `{{resume}}` = the chosen template's stored **`base_text`** (not
the draft, not the base selection), `{{company}}`, `{{role}}`. Base picker remembers the last name
(`lastBase`). `base_text` comes from Save as base (`toPlainText`, which never reads the header) or
from the Files & prompt box (hand-pasted). No model is called. Owned by `9d-prompt-discovery`.

## 7. Overleaf path

Nothing calls Overleaf. The user pastes the copied .tex into Overleaf by hand; Overleaf shows the
PDF. Two returns: (a) the Chrome extension notices the next Overleaf PDF download within 2 hours of
a capture and posts it to `/api/extension/resume`, which uploads and `attach_resume_pdf`s it to that
job; (b) the bullet line-fit panel asks "how many lines did it take in Overleaf?" and stores the
answer as the template's `line_fit` calibration.

## 8. SWE / AI/ML–specific wording and logic

Universal UI (to fix in 9D-02):
- `lib/resumeBank.ts`: `BankTag = "swe" | "aiml"`, `BANK_TAGS` labels "SWE", "AI/ML", `toggleTag`
  keeps that order. Used by `TagToggles`, `ResumeBank` (`TagChips`), `DraftSkills`, `ResumeBuilder`
  (SaveToBank toggles, swap/add pickers' tag names).
- `lib/resumeBuilder.ts` `templateTag(name)`: SWE → swe, AI/ML|AI|ML → aiml by **name**, so a renamed
  template loses its tag and a new template called "ML" shares AI/ML's.
- Database: the three `tags` CHECKs and `resume_tags_ok` (message "Tags must be swe or aiml.").
- Entry kinds fixed to experience/project/education (DB CHECK, `ENTRY_KINDS`, `readEntry`, generator,
  plain text). No certifications or user-titled sections; section titles outside the parser's
  aliases are dropped from output.
- `tech` labelled "Tech" in `EntryForm` (SWE wording).
- Templates screen: "Not a known section, so it would be left out"; no way to add a section title.
- `lib/resumeData.ts` comment "(SWE, AI/ML)"; `lib/about.ts` mentions "SWE, AI/ML and any added"
  (owned by `9d-prompt-discovery`).
- `resume_pdf_name` / `resumesZipName`: `ritvik_mahapatra_…` file names (owner's own name, hard-coded;
  not a 9D-02 item, listed for the backlog).

Owner-only, kept as is (brief): `scripts/import-resume.mts`, `lib/resumeImport.ts`,
`lib/resumeTex/merge.ts` (`--swe`/`--aiml`, template names `SWE`/`AI/ML`).

## 9. Overwrite summary for `9d-editor`

| Behaviour | Can overwrite the bank | a base | a saved snapshot |
|---|---|---|---|
| Bank screen edit (entry, bullet, skill line) | yes, in place | yes, indirectly: every base naming the id renders the new text | no |
| Bank screen remove | soft delete | yes, indirectly: bases silently drop the id | no |
| Tailor resume edits | no (draft only, local) | no | no |
| Save to bank | no (insert only) | no | no |
| Copy LaTeX | no | no | no (new row; same hash = `exists`) |
| Save as base (`UseAsBase`) | no | **yes, whole `base_selection` + `base_text`** | no |
| Files & prompt base text box | no | **yes, `base_text`** (drifts from `base_selection`) | no |
| Templates screen save | no | preamble/header/section order in place (affects every future copy) | no |
| Import script | entry fields, adds tags | yes, by template name | no |
| Applying a to-apply item | no | no | moves rows; a duplicate live snapshot is soft-deleted |
| Purge | no | no | PDFs only, permanently |

## 10. Open real-data questions (run on prod by the owner; I can't read it)

```sql
-- Templates and their names: do any besides SWE / AI/ML exist, and would the legacy rule key them?
select user_id, id, name, deleted_at is not null as removed, created_at
from public.resume_templates order by user_id, created_at;

-- Every tag value in use (expect only swe, aiml).
select 'entries' t, unnest(tags) tag, count(*) from public.resume_entries group by 1, 2
union all select 'bullets', unnest(tags), count(*) from public.resume_bullets group by 1, 2
union all select 'skill_lines', unnest(tags), count(*) from public.resume_skill_lines group by 1, 2;

-- Section titles in use, and whether any isn't a parser alias (it renders nothing today).
select distinct unnest(section_order) from public.resume_templates where deleted_at is null;

-- Users other than the owner with any resume rows (do non-owners use the bank yet?).
select user_id, count(*) from public.resume_entries group by 1;

-- How many template / entry actions would Undo now report as conflicts after the new column
-- (template actions only; entries get no column).
select count(*) from public.actions where table_name = 'resume_templates' and undone_at is null
  and after is not null and not after ? 'tag_key';

-- Snapshots per template, including any pointing at a removed template.
select template_id, count(*) from public.application_resumes where tex is not null group by 1;
```
