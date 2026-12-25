# TALOS — now

What's happening this week. Read it at the start of a task. The coordinator updates it in the
same push as each merge into `prestaging`, and after each promote or ship; builders don't edit
it. Last updated 2026-12-25 (after the swipe-row Delete flash fix) from
branches, commits and `npm run builder -- status`. "(?)" marks what that couldn't settle. Tasks and briefs live in the
[development hub](https://talos-development-hub.niftysundae32.chatgpt.site/), whose phase
letters are the ones to use.

## In progress

- **9H** (default workspace, onboarding, Home cards): built, reviewed and on `prestaging`,
  waiting to promote. Nothing building.
- **9G** (capture and integrations): the capture foundation is on `prestaging`. (?) Whether
  more 9G waves are planned.
- **Fold design across TALOS** (the owner liked the job page's folds and asked for them
  elsewhere): done and on `prestaging` for Recruiting, Finances, Watch, Learning and Settings.
  Nothing building. Each area was audited by screenshot; only text-heavy secondary sections fold.
- 9A–9C are on prod. 9D (resume building), 9E (interviews and preparation) and 9F (contacts
  and follow-ups) are on staging, with their reviews.

## Next (proposed order)

1. Decide the remaining privacy gaps in PRODUCT.md: journal text in unprefixed Chat messages
   and one-shot `EOD:` messages.
2. Finish 9G. Promote 9H and test it on staging (its switches need the migrations).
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
- **On `prestaging`, waiting for you to promote it** (no migrations): tapping a logged food now shows a servings stepper right in that sheet, with the new calories and protein as you change it and a Save (Bruce's report); a fast scroll no longer flashes the red Delete square behind journal entries and other swipe rows; Resume tools and Resume
  files as folds, then every job page section as a fold with a one-line summary; the contact
  page, the interview page's job sections, the Preparation, Recruiting overview and Callbacks
  period summaries and LeetCode's breakdown as folds; Finances' bank Connections and Saved
  spendings, Watch's Hidden sources and a curriculum's replaced modules as folds; Settings' Chrome add-on, How Talos works, End of day
  and Users explanations as folds, and Trackers' groups drawn like fold rows; Work and Content become categories in Journals; one Resume page with
  Documents inside it; Add debrief inside the + sheet; the Journals card follows Personal;
  Copy user context and Copy app context move to Settings > Data, and Copy app context now
  carries NOW, PRODUCT, DECISIONS and ROADMAP; 9G's capture foundation (typed jobs, CSV import
  and the Chrome extension save the same way and flag duplicates; extension 0.4.0); 9H's
  optional Career setup (onboarding and Settings > Career setup), the Recruiting overview (bare
  `/tabs/recruiting`, the Recruiting group, and a button on Applications), and Home's recruiting
  numbers (labels say the period; the Callbacks card now counts held events only; the new rows
  are opt-in, so existing Homes keep their rows); in New group / Edit group, picked trackers reorder by
  dragging their grip, × removes, and the Order in the group fold is gone; the Seasons export
  lists every journal entry written between each season's dates under that season; **with migrations**
  `20261225180000` and `20261225180100`: Preparation, Contacts and Resume get their own on/off
  switches (Settings > Trackers, Career setup, a Hide button on each screen). Accounts with
  Applications hidden get all three hidden so their Home doesn't change. They only work once the
  migrations reach that database (staging after promote).
- **Older unmerged branches**: `6d-journal-capture`, `recruiting-adaptive` (superseded by 9H's Career setup layout),
  `weight-export-no-lifts`, `lifts-export-button`, `group-export`, `protein-factor` (suggests
  0.8 g protein per lb; the app says 0.7), `consistent-tracker-menus`, `watch-card-refresh`,
  `home-stat-labels`. Each has 1–2 commits not in `prestaging`. (?) Some may be superseded by
  later merges; keep, merge or drop?
