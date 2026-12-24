# TALOS — now

What's happening this week. Read it at the start of a task; update it when you finish one.
Last updated 2026-12-24 from branches, commits and `npm run builder -- status`. "(?)" marks
what that couldn't settle.

## In progress

- **Recruiting overhaul (Phase 9).** 9A (opportunity contract v1), 9B (one opportunity list,
  job page, capture, status stages) and 9C (document library, job page Documents, Documents
  screen) are merged into `prestaging` and on staging. No builder is running. 9D–9I have no
  branches yet.

## Next (proposed order)

1. Decide how to close the journal and Season privacy gaps listed in PRODUCT.md.
2. 9E: generic interviews and prep, with custom activity types.
3. 9F: lightweight contacts and follow-ups.
4. 9D: optional power-user resume building, now that 9C is in.
5. 9G and 9H once their flows exist. (?) Check the development hub's live statuses first.

## Waiting on my review

- **The staging batch** (54 commits on staging, not on prod): Phase 9A–9C, unified journals
  (6F) and journal capture, editable journal entry dates, the Season example rewrite, Copy user
  context, everyday-settings priority for non-owner accounts. It has migrations. Ship only
  when you say so. (?) Whether you've tested it on staging yet.
- **`no-resume-name`**: finished, not merged. TALOS stops asking for or showing which resume
  name went with an application. (?) Whether this was your call.
- **Older unmerged branches**: `6d-journal-capture`, `recruiting-adaptive`,
  `user-settings-priority`, `weight-export-no-lifts`, `lifts-export-button`, `group-export`,
  `protein-factor` (suggests 0.8 g protein per lb; the app says 0.7), `consistent-tracker-menus`,
  `watch-card-refresh`, `home-stat-labels`. Each has 1–2 commits not in `prestaging`.
  (?) Some may be superseded by later merges; keep, merge or drop?
