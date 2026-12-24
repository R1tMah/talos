# Resume bases and sections — contract (9D-02)

What `9d-editor` (and anything later) builds on. Schema: `supabase/migrations/20261224100000_resume_bases.sql`.
Behaviour today and its overwrite risks: `docs/recruiting/9d-resume-audit.md`.

## 1. A base

A **base is a `resume_templates` row** the user names. The UI calls it a template on the Templates
screen and a base on Resume Base; it's the same row. It holds the LaTeX around the resume
(`preamble_tex`, `header_tex`, `skills_open_tex`, `section_order`), the base resume itself
(`base_selection`, bank ids in order), its prompt text (`base_text`) and `line_fit`.

### Its key

Bank items say which bases they're meant for by carrying the base's **key** in `tags`.

```
key = tag_key ?? legacy(name) ?? id
legacy(name): name lowercased, everything but a–z removed; 'swe' → 'swe'; 'aiml' | 'ai' | 'ml' → 'aiml'; else none
```

- SQL: `public.resume_template_key(t public.resume_templates) → text`.
- TS: `baseKey({ id, name, tagKey })` in `lib/resumeBaseKey.ts`. A unit test pins the SQL text to it.
- `tag_key` is set to the row's id by `add_resume_template` (blank or copy) for every template added
  from now on, so a new base never picks up a legacy key (a new "ML" doesn't share AI/ML's tags).
- Rows from before the migration have `tag_key` null and resolve as before: the owner's `SWE` → `swe`,
  `AI/ML` → `aiml`, anything else → its id.
- **Renaming** a template whose `tag_key` is null freezes its current key into `tag_key` in the same
  logged update (`update_resume_template`), so its tags survive the rename. Undo puts back both the
  old name and the null.
- A key is never reused for another base, and never changes once frozen. Don't write `tag_key`
  from the app; only these functions do.

### Bases in the UI

- `baseTags(templates) → { key, label }[]` (`lib/resumeBaseTags.ts`): one toggle per live template,
  labelled with its name, in template order (two old templates sharing a legacy key share a toggle,
  labels joined " / ").
- `tagNames(tags, bases)` (`lib/resumeTagNames.ts`): an item's base names, for pickers; a key no live
  base has is left out (show "untagged" when it returns "").
- `BaseTagsContext` (`components/resume/BaseTagsContext.ts`) carries `baseTags(...)` to `TagToggles`
  and the bank's tag chips. Provide it wherever those render (the bank screen and the builder do).
- Tailor resume uses `baseKey(template)` as the tag when adding a bank entry (`addEntry(draft, entry,
  bank, key)` adds the bullets tagged for that base, else all) and as the default tag of Save to bank.

### Adding, renaming, removing a base

| Write | Call | Notes |
|---|---|---|
| Add blank | `bankApi.addTemplate(null, name)` → `add_resume_template(null, name)` | defaults: no preamble (Copy LaTeX stays blocked until one is pasted), sections `education, experience, projects, skills`, empty base |
| Add copy | `bankApi.addTemplate(sourceId, name)` | copies LaTeX, section order, base selection and base text; **not** the source's key: items tagged for the source aren't tagged for the copy |
| Rename / edit LaTeX | `bankApi.updateTemplate(t, { name?, preambleTex?, ... })` → `update_resume_template` | freezes the key on rename (above) |
| Remove | `bankApi.removeTemplate(t)` → `remove_resume_template(id)` | soft delete, logged, Undo restores |

All are security invoker under RLS (`user_id = auth.uid()`), log one `actions` row, return
`{status, row, action_id}`. Names are unique per user among live templates (any case).

**When a base is removed:** bank items keep its key in their tags (no write to any bank row), its
toggle and chips disappear (`baseTags` lists live templates only), and editing an item keeps the
hidden key (`toggleTag(tags, key, order)` preserves tags outside `order`). Saved snapshots keep
their `template_id`. Undo of the removal brings the toggle back with every tag intact. If a new
template took the name meanwhile, that Undo fails on the name index instead of making two.

## 2. Tags

- A tag is a key: `^[a-z0-9][a-z0-9_-]{0,63}$`, at most 50 per item. `swe`, `aiml` and a uuid qualify.
- Enforced by the three tables' `*_tags_check` → `public.resume_tag_keys_ok(tags)` (raw values) and by
  every write function through `public.resume_tags_ok(tags)` (after `resume_norm_tags`: trimmed,
  lowercased, distinct, sorted). Send keys from `baseTags`; never type them.
- A tag isn't checked against live bases: a removed base's key stays valid.
- Four older functions (`save_bullet_to_bank`, `update_resume_bullet`, `add_skill_line`,
  `update_skill_line`) still say "Tags must be swe or aiml." when a tag is malformed. The app never
  sends a malformed tag, so the message can't appear; redefine them only if a caller ever types keys.

## 3. Section kinds

`resume_entries.kind` (`public.resume_kind_ok`, mirrored by `isEntryKind` in `lib/resumeTex/isEntryKind.ts`):

| Kind | Fields used | LaTeX | Plain text head |
|---|---|---|---|
| `experience` | title = role, org, dates_text | `\resumeSubheading{role}{dates}{org}{}` | role \| org \| dates |
| `project` | title = name, tech ("Skills / tools" in the UI), dates_text, url | `\resumeProjectHeading{name $|$ tech}{dates}` | name \| tech \| dates |
| `education` | raw_tex (verbatim), title = label not printed | the block | block as text |
| `certification` | title = name (required), org = issuer, dates_text, url | `\resumeProjectHeading{\textbf{name} $|$ issuer}{\textbf{date}}` | name \| issuer \| date |
| `custom:<Section title>` | title, org = subtitle (title or subtitle required), dates_text, url | with a subtitle: `\resumeSubheading{title}{dates}{subtitle}{}`; without: one line like a certification | title \| subtitle \| dates |

All kinds but education take bullets (`resume_bullets`), skill lines stay separate. `url` is TeX-ready
and checked by `copyLatexBlockers` for project, certification and custom entries.

### Custom sections

- The title lives in the kind: `custom:Clinical rotations`. Build it with `customKind(title)` (tidies
  whitespace exactly as the database's `resume_kind()` does) and read it with `customTitle(kind)`.
  Nothing else should parse the string. Titles are plain text, 1–100 characters.
- Why not a column: Undo compares whole rows, so a new `resume_entries` column would turn every Undo
  of an entry action logged before the migration into a conflict.
- `add_resume_entry` tidies the kind itself. `update_resume_entry` never changes a kind, so a custom
  section can't be renamed yet (re-add the entries under the new title; a rename would be a new
  function that rewrites the kind of each entry, logged per row).
- Validate a new title with `customSectionProblem(title)` (`lib/customSectionProblem.ts`): blank,
  over 100, or a built-in section's title ("Experience", "Skills", "Certifications"…) is refused,
  because that title in a section order prints the built-in section.
- The entry unique key is unchanged, `(user_id, kind, lower(org), lower(title), dates_text)`, so the
  same title/org/dates in two custom sections are two entries; in one section, `exists`.

### Sections in `section_order`

`section_order` holds titles **as LaTeX**, printed verbatim in `\section{...}`.
`resolveSection(title) → { kind, title, key } | null` (`lib/resumeTex/generate.ts`):

- `kind`: a parser section (`education`, `experience`, `projects`, `skills`, by `SECTION_ALIASES`),
  `certifications` ("Certifications", "Certificates", "Licenses", "Licenses & Certifications"…), or
  `custom` for any other non-blank title.
- `key`: what entries match: `entrySection(entry.kind)` (`experience`, `projects`, `education`,
  `certifications`, `custom:<sectionTitleKey(title)>`). Titles compare by `sectionTitleKey`: read as
  plain text, lowercased, whitespace collapsed. `"Clinical  Rotations"` in the order matches
  `custom:clinical rotations`.
- A section prints once (the first title with its key), and prints nothing when no entry matches.
  A title that printed nothing before still prints nothing unless a custom entry now has that title:
  the owner's resumes render byte for byte as before (`tests/unit/resumeGolden.test.ts`).
- Add a typed title with `addSectionTitle(order, typed)` (`lib/addSectionTitle.ts`): it escapes it
  (`R&D` → `R\&D`), refuses a duplicate section, a blank, over 100 characters, or a 13th title.
  Display a title with `texToText(title)`.
- `copyLatexBlockers(selection, order)` blocks an entry whose section the order lacks, naming it
  (`sectionName(kind)`: "certifications", "“Publications”"). `sectionGroups(draft, order)` groups
  the builder by section key (`g.kind` is that key; `"none"` collects the unplaced).
  `baseFromDraft` leaves unplaced entries out of a base, listed as `section`.
- `toPlainText` (Copy as prompt's base text) follows the same rules, never reading the header.

### Bank screen

`groupBank(entries, bullets) → BankGroup[]` (`lib/resumeBank.ts`): Experience, Projects, Education,
Certifications (always), then one group per custom section with an entry, by its first entry's age,
labelled with its title as written. `emptySections(order, entries)` lists custom titles in an order
that no live entry has. `ENTRY_KINDS` is the fixed four.

## 4. What `9d-editor` may and may not change

May:
- Build the tailoring workspace on `Draft` / `toSelection` / `generate` / `toPlainText`, add
  save-as-new-base (`add_resume_template` then `update_resume_template` with the base), reset to
  base, snapshot immutability checks, the structured editor and layouts.
- Add new write functions (e.g. renaming a custom section, saving a base under a new name) in its
  own migration, following §1–3: security invoker, logged, keys from `resume_template_key`.
- Change labels and layout of the bank and builder.

May not (without a new decision):
- Write `tag_key` other than through `add_resume_template` / `update_resume_template`, change a
  frozen key, or reuse a key.
- Derive a base's key from its name anywhere but `baseKey` / `resume_template_key`.
- Rewrite existing tags or kinds (`update` of bank rows outside a user's own edit), or add a column
  to `resume_entries` (see Undo above) without an owner-approved actions backfill.
- Change how existing kinds render (golden files) or parse (`lib/resumeTex/parse.ts`, the import).
- Put SWE / AI/ML wording in the universal UI (`tests/unit/resumeBases.test.ts` scans for it).
- Generalize `scripts/import-resume.mts` (owner's `--swe`/`--aiml` tool; stays as is).

## 5. Known gaps left on purpose

- Undo of a `resume_templates` action logged **before** the migration reports "conflict" (the live
  row now has `tag_key`, the logged one doesn't). Prior migrations fixed this with an `actions`
  backfill (category 4), which is the owner's call and not in this branch. If wanted, as its own
  migration after `20261224100000`:

  ```sql
  update public.actions
  set before = case when before is not null and not before ? 'tag_key' then before || '{"tag_key": null}'::jsonb else before end,
      after = case when after is not null and not after ? 'tag_key' then after || '{"tag_key": null}'::jsonb else after end
  where table_name = 'resume_templates' and row_id is not null
    and ((before is not null and not before ? 'tag_key') or (after is not null and not after ? 'tag_key'));
  ```
- No custom-section rename (above). No reorder of the bank's custom groups.
- `resume_pdf_name` / the zip name still use the owner's own name (outside 9D-02).
