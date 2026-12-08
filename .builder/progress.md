# Settings > Export: copy several tabs' exports as one

## Status: done, committed on branch `combined-export` (not pushed or merged)

## What's built
- `lib/exportAll.ts`: the registry `EXPORTS` (each tab has a label, group, ordering note,
  archive key, option, and `load()`), `planExport` (picked tabs to sections in list order),
  `combineExports` (the document) and `assembleExport` (waits for loads, blocks on failures,
  and honours "Copy without them").
- `app/settings/export/page.tsx`: switches grouped Weight / Nutrition / Runs / Finances /
  Recruiting / Interviews / Journals / Once in a while / Settings, with Select all and Clear.
  The selection is kept in localStorage (`talos.export.picked`). Picked tabs load right away,
  showing "Loading n of N…", then the size ("X entries in N sections, about Nk characters").
  Copy as markdown and Download (`talos-export-<date>.md`) come after that.
  - When a tab fails, the page names it and offers Retry and "Copy without them". Copy stays
    disabled until one of those is chosen. Dropping one failure doesn't let a later different
    failure through.
  - Applications shows "Include job descriptions" under it when picked. It's off by default
    and isn't remembered, like the tab's sheet.
  - Loaded sections are dropped on any data change (`useDataChanged`). A generation counter
    stops a stale read from landing after that.
- A "Export tabs" row on Settings, in the Data group.

## Decisions
- **Same text as each tab's own Copy.** The sheet's Copy composition moved into
  `copyText()` (`lib/exportTab.ts`), which `ExportButton` and the registry both use.
  Weight's log building moved into `weightLogOf()` (`lib/weightData.ts`), used by the Weight
  page too. Screen hooks now call plain loaders: `loadWeightData`, `loadRuns`,
  `loadApplications`, `loadFinances` (was private `load`), `loadSeasons`, and
  `loadLiftsExport` (now Weight's add-on loader too). The live tabs reuse `loadExport`.
- **Lifts picked with Weight** becomes Weight's section with the add-on on ("Weight and
  Lifts"), exactly as Weight's sheet does it. Picked alone, Lifts is its own section. The top
  line counts picked tabs, so that case counts 2.
- **The ordering note** sits on an italic line above each section (`_Weight, oldest first._`).
  It's outside the tab's text, so the section itself stays byte-identical. Sections are
  separated by `---`.
- **Archived tabs are shown greyed and marked "Archived"**, and can't be picked. A remembered
  pick of an archived tab is kept but not exported. Finances is hidden when `FLAGS.finances`
  is off. Behavioral and Recommendations have no Export button, so they aren't listed.
- No database changes.

## Checks
- `npx tsc --noEmit` and `npm run test:unit` pass (72 files).
- `tests/unit/exportAll.test.ts` (27 tests) uses a mocked Supabase client:
  - each tab's section equals that tab's own Copy for the same data;
  - Weight+Lifts and Applications+JDs;
  - a failed read rejects instead of giving an empty section;
  - list order, separators and the top line;
  - the loading and failed / "Copy without them" paths;
  - a grep of every `<ExportButton tab=…>` and `NotepadScreen kind` stays in sync with `EXPORTS`.
- Broke the code on purpose 8 ways, and the tests caught every one: Weight's text override,
  the Lifts add-on, pick order, ignoring failures, a too-loose skip, the separator, a missing
  tab, and Long Term's text.
- `next build` compiled, and `/settings/export` is in the route list. The build then stopped
  on Next's own security-advisory check for the installed Next version, which this change
  didn't cause.

## Open
- I couldn't click through it in a browser, because the route redirects to /login. The owner
  should check it: pick Weight, Lifts and Recruiting (Applications and Callbacks), press Copy,
  and paste.
