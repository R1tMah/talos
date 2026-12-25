# TALOS — now

What's happening this week. Read it at the start of a task. The coordinator updates it in the
same push as each merge into `prestaging`, and after each promote or ship; builders don't edit
it. Last updated 2026-12-25 (after the connector's Season privacy fix, 9G's capture foundation and the copy rows' move) from
branches, commits and `npm run builder -- status`. "(?)" marks what that couldn't settle. Tasks and briefs live in the
[development hub](https://talos-development-hub.niftysundae32.chatgpt.site/), whose phase
letters are the ones to use.

## In progress

- **9H** (default workspace, onboarding, Home cards): three builders running from another
  session: setup, overview and metrics.
- **9G** (capture and integrations): the capture foundation is on `prestaging`. (?) Whether
  more 9G waves are planned.
- 9A–9C are on prod. 9D (resume building), 9E (interviews and preparation) and 9F (contacts
  and follow-ups) are on staging, with their reviews.

## Next (proposed order)

1. Decide the remaining privacy gaps in PRODUCT.md: journal text in unprefixed Chat messages
   and one-shot `EOD:` messages.
2. Finish 9G and 9H.
3. 9I: migration, QA and independent beta testing.

## Waiting on my review

- **Connector Season privacy fix, to ship on its own** (no migration): asking Claude for a
  season gives its name, dates and figures, never its plan or updates. On `prestaging`, and on
  branch `connector-no-season-text`, which sits directly on prod's `main`, so it can go to prod
  ahead of the staging batch once you say so.
- **The staging batch** (64 commits on staging, not on prod): 9D's bases and editor, 9E's
  interviews and preparation log, 9F's contacts, and their reviews. It has three migrations
  (resume bases, interview events and preparation log, contacts). Ship only when you say so.
  (?) Whether you've tested it on staging.
- **On `prestaging`, waiting for you to promote it** (no migrations): Resume tools and Resume
  files as folds; Work and Content become categories in Journals; one Resume page with
  Documents inside it; Add debrief inside the + sheet; the Journals card follows Personal;
  Copy user context and Copy app context move to Settings > Data, and Copy app context now
  carries NOW, PRODUCT, DECISIONS and ROADMAP; 9G's capture foundation (typed jobs, CSV import
  and the Chrome extension save the same way and flag duplicates; extension 0.4.0).
- **Older unmerged branches**: `6d-journal-capture`, `recruiting-adaptive`,
  `weight-export-no-lifts`, `lifts-export-button`, `group-export`, `protein-factor` (suggests
  0.8 g protein per lb; the app says 0.7), `consistent-tracker-menus`, `watch-card-refresh`,
  `home-stat-labels`. Each has 1–2 commits not in `prestaging`. (?) Some may be superseded by
  later merges; keep, merge or drop?
