# 10F: Weight regression and usability validation

Written 2026-12-27. Checks whether 10A–10E make Weight easier for someone new to it, and whether
they lose history or break a flow that worked before. Fixes are limited to confirmed regressions
(works before, broken after). Everything else is written up here and not built.

## Setup

- **Before** = `origin/main` as it was at the start of this task (`7451e78c`). It already had
  10A and 10B, so the before/after diff is 10C, 10D, 10E and the 10B follow-ups. **After** = this
  branch at `prestaging` `7d970b7e`. Note: during this task `origin/main` and `origin/staging`
  moved to `c041f2f8`, which contains `7d970b7e`. So 10A–10E reached prod while this ran, and the
  "before" here is the prod that preceded that ship.
- Both ran locally against **staging's database** (`hbniqpobabqmvfatavjf`), with
  `NEXT_PUBLIC_ONBOARDING=off` and password sign-in. Before ran on port 3048 from a detached
  worktree, after on port 3049 from this branch. Weight needs no migration. Prod's database was
  never read or written.
- Accounts: only two synthetic personas, seeded through `demo-seed --staging --persona` (the
  app's own write functions, signed in as the persona):
  - `9i-weight-empty@talos.app`: Health & fitness picked, no weigh-ins, phases, breaks or notes.
  - `9i-weight-history@talos.app`: `scripts/personas/weightHistoryFixture.mjs` with today =
    2026-12-27. That's 707 weigh-ins over 104 logged weeks from Oct 28, 2024, 10 notes, 4 phases
    and 5 breaks (one open). The unit tests import the same fixture.
- Headless Chromium (Playwright 1.66, run from outside the repo): 1280×900 desktop, and 375×812
  with touch and mobile emulation. Dark and light theme (light set the way Settings does,
  `talos.theme`). 200% text means the root font at 32px, as in 10E. Screens and text dumps were
  read for each check. Shots worth keeping are in `docs/weight/10f-shots/` (synthetic data only).

## Verified

Each item was seen, not assumed. "Both" means before and after behaved the same.

### History is intact (10F-02)

| Check | Evidence | Result |
|---|---|---|
| Record counts and IDs | `snapshot-counts` (now covering `weights`, `notes`, `phases`, `breaks`) for weight-history before any browsing, then after the whole session. `--compare`: "Nothing lost or changed". The only differences were 4 notes added and undone (soft-deleted) and 8 action rows. | ✓ |
| Averages view, both orders | All 104 rows read from the page on both servers match averages and "N/7" worked out from the raw fixture. Oldest first is exactly newest first reversed. | ✓ both |
| Entries view, both orders | 707 rows on both servers, each weigh-in exactly once, in date order, with its lb value (one decimal) and its own note. 5 break dividers, the same on both servers. | ✓ both |
| Timeline, both orders | 707 weigh-ins in date order and 104 week averages. Every note appears once. On after, the note that repeats its weigh-in's note shows once (by design, 10C). On before it shows twice. | ✓ |
| Notes byte for byte | Every text element with `white-space: pre-wrap` was read with `textContent`. All 33 texts (10 notes, 21 weigh-in notes, 2 phase descriptions) matched the fixture exactly, including the 6-line note with a blank line, leading spaces, a trailing space, "—", "½" and "8–10k". | ✓ both |
| No made-up values | Missing weeks (three single weeks and a six-week gap) get no Timeline week card, no Averages row and no chart point. A gap week that holds a note or a break shows as "No weigh-ins" with that record. The chart line breaks across the six-week gap only. | ✓ |
| Phases and breaks | Phase-start cards sit at their start week, with name (or "2200 cal" when unnamed), calories and the description verbatim. The open break reads "Dec 25–today" (Timeline) and "Dec 25 – ongoing" (chart detail). A break ending on a weigh-in day puts its divider on the right side of that day. | ✓ |
| Logical dates and times | Covered by the fixture test (below). On screen, weigh-ins taken 00:40, 03:59 and 00:30 (Monday) show on the day before, and the 00:30 one sits in the previous week's card. Staging's `created_at` is the seed time, because write functions stamp it, so the on-screen time order inside a day can't be checked with seeded rows. | ✓ dates; times n/a |
| Units | lb, one decimal, in the summary, chart, all three views and the export. | ✓ both |
| Export | Weight's Export: Copy as markdown (15,708 characters) and Download CSV (728 lines) are byte-identical before and after, and every note body is in the markdown. `lib/exports`, `lib/weightLog.ts`, `lib/weightData.ts` and the export snapshot test are unchanged since `7451e78c`. | ✓ both |
| "Partial" reads neutrally | After: Timeline says "7 of 7 days so far" on the current week and plain "N of 7 days" elsewhere. Averages tags the six weeks of 1–6 days "partial" (outlined tag). Before: Timeline said "7 of 7 days · partial" on a complete current week, which was wrong. | ✓ improved |

The unit regression test is `tests/unit/weightHistoryFixture.test.ts`. It covers averages and day
counts, every record exactly once in Timeline and Entries in both orders (on four "today"s: a
Wednesday, a Monday, a Sunday and a DST Sunday), order, the chart's gap split, and the export
keeping every note. It was **shown to be load-bearing**: each of these five breaks made it fail,
and it passed again once each was restored.

1. The repeat-note filter removed in `weightTimelineRecords`.
2. `orderWeightLog` no longer reverses a week's lines.
3. `weightDailyItems` always sorted ascending.
4. A week's day count capped at 6 in `buildWeightLog`.
5. One line dropped from gap weeks in `buildWeightLog`.

### Flows (10F-03)

All of these ran on after against `weight-empty`. The database state was read back as the persona
after every step.

| Flow | Result |
|---|---|
| Weigh-in: add, Undo, add again | ✓ the row is saved, then soft-deleted by Undo |
| Same-day replace prompt | ✓ "Update Dec 27? Weight 185.4 → 184.9 · Cancel · Confirm". Confirm updates the row, and Undo puts 185.4 back. Cancel leaves it alone (also on weight-history). |
| Weigh-in edit (its note) → Confirm changes → Undo | ✓ |
| Note: add (multi-line), edit → Confirm → Undo, delete → Confirm → Undo | ✓ the text is restored byte for byte each time |
| Phase: add, edit → Confirm → Undo, delete → Confirm → Undo | ✓ |
| Break: add, edit → Confirm → Undo, delete → Confirm → Undo | ✓ |
| Weigh-in delete from Entries (row → Delete → Confirm) → Undo | ✓ |
| Import from notes | ✓ It found 3, 2 new and 1 different from what's logged (it said so). It left out the "Week 1 average" line and a stray line. Importing 2 weigh-ins then one Undo took both back. |
| Same flows on before | Weigh-in, replace, weigh-in note, note add/edit/delete and Entries delete behaved identically, with Undo. Phase and break editing on before weren't scripted, since its controls differ (Edit phases list, Add break button). |
| Chat | Chat "weighed 186.0 lb yesterday" (staging's model key) answered "Saved: Weight 186.0 lb, Dec 26 · Undo", and Weight showed it (2 of 7 days, average updated). The Chat/MCP weight code is unchanged except `toLb` moving to `lib/toLb.ts` with the same formula. `connector.test.ts` covers `log_weight`. |
| MCP `log_weight` and the connector's weight reads | Not called live: the local MCP token belongs to the owner's account. Diff only (unchanged). |
| No-AI | With AI off on weight-empty, the tab bar shows Home · Quick log · Settings, and Weight adds and undoes a weigh-in normally. AI was turned back on afterwards. |
| Account isolation | Signed in as each persona, every Weight table returns only that persona's rows: "others' rows 0" for weights, notes, phases and breaks. weight-empty sees none of weight-history's 707. |
| Nothing sent to a model | No Weight component or `lib/weight*` module calls an API route or a model. Import parses in code. |

### Walkthrough as a new user (10F-01)

These ran on both personas, at 1280 and 375 (touch), before and after. "Actions" counts taps and
fields up to and including Save.

| Task | First thing tried | Worked? | Actions | Hesitation |
|---|---|---|---|---|
| a. Log a weigh-in | The floating + | ✓ | After: 4 (+, Weigh-in, type, Save). Before: 3 (+ opened the form straight away). | **Empty account:** the only large button on the page is **Import from notes**, so the first thing a newcomer sees invites pasting a note they may not have. The empty-state help says "Add one with Add", but nothing on screen is labelled Add (the + is "Add to Weight" only to a screen reader). With history the field is prefilled with the latest weight, and a second weigh-in today goes straight to the replace prompt, which is clear. |
| b. Find the weekly average | The summary at the top | ✓ | 0 | None. "This week avg · 7 of 7 days · Dec 21–27" sits beside "Latest weigh-in", now clearly apart. |
| c. Add a note | + → Note (after). "Add note" by History, Timeline only (before). | ✓ | 4 | After: the menu names the four kinds, and the note shows under today's weigh-in at once. Before: there was no way to add a note from Averages or Entries. |
| d. Inspect a phase | The phase name in the chart header ("2200 cal", dotted underline) | ✓ both | 1 | **It opens the Edit phase form, not a read-only view.** A newcomer who only wanted to look lands in an editor with Delete in it. The chart's selected-week detail and the Timeline card show the phase read-only, but take a week selection or a scroll first. |
| d. Inspect a break | The dashed band on the chart | ✓ | 1 | After: "Break · Recovering from a cold · Dec 25 – ongoing · Edit break · Back to this week". Before had no Edit break. |
| e. Find a week over a year ago | History's **Go to** with a date, then **Go** | ✓ both | 3 | After lands on "Jun 9–15, 2025", opened, with its year. Before landed on the same week, but with no year anywhere on its cards. The chart's 3 months / 6 months / 1 year / All range and its month labels ("Oct '24 · Nov '25 · Dec '26") also help. **Latest** brings you back. |

### Views and devices (10F-04)

- **Standalone `/tabs/weight` and the Weight/Lifts group** (`/tabs/group/<id>`) at 1280 and 375
  with touch, dark and light theme, normal and 200% text, each in Timeline, Averages and Entries.
  Everything renders. At normal text nothing crosses the screen edge. The light theme was
  readable throughout (`docs/weight/10f-shots/desktop-light-timeline.png`).
- **Coherence**, run on standalone and group at both widths. Set the range to 1 year, tap a week
  on the chart, then Show in history: that week opens in Timeline. Switch to Averages: the chart
  keeps its selection, and Show in history puts that row in view. Sort → Oldest first holds across
  views. Entries + Go to (Mar 5, 2025) puts that week's Monday in view. Opening a row's editor
  and closing it changes nothing. Latest goes back to the newest week. All of this is consistent.
- **Group member switch.** Weight → Lifts → Weight resets range, selection, view and sort to
  their defaults (`?tab=weight`). Before did the same: the state lives in the screen and isn't
  persisted (10A contract).

## Not verified / assumed

- A real phone (iOS Safari or Android Chrome), the installed PWA, the iOS date picker on Go to,
  iOS text zoom (200% root font stood in for it), and VoiceOver or TalkBack. Touch was Chromium's
  emulation.
- Chart drag (touch-and-drag selection) and swipe-left-to-delete in Entries. Delete was tested
  through the row's sheet.
- Live MCP `log_weight` and the connector's weight reads (diff and unit tests only, as above).
- Timestamp order within a day for real entries near midnight (seeded rows all carry the seed
  time). Logical-date assignment is covered by the fixture test.
- Phase and break editing on before.
- Weight's other entry points into the same data (Home card, weekly email) weren't opened.

## Observed friction

What tripped the walkthrough, as observed. Not changed.

1. **Empty state leads with Import.** On a new account the one prominent button is Import from
   notes. Logging a first weigh-in means finding the floating + at the bottom right. At 375 the
   + also covers the end of the "No breaks yet…" help line
   (`10f-shots/empty-phone-landing.png`).
2. **"Add one with Add" names a button that isn't labelled.** The + shows only a plus sign.
3. **A weigh-in is two taps now** (+ then Weigh-in), against one before. This was the owner's call
   in 10D, and it was noticeable in the walkthrough because weigh-ins are the most common action.
4. **Tapping the chart's phase name opens an editor** (both servers), when the task was to look.
5. **No year on Averages rows or Entries dates** (both servers). In a two-year history, "Dec
   22–28" and "Sun Dec 27" are ambiguous. Timeline and its month headings show the year since 10C,
   but Averages and Entries don't (`10f-shots/averages-no-year.png`). Phase-start cards also say
   "from Jun 16" without a year.
6. **The Undo toast can sit over an open sheet's lower fields** (both). Its text is generic for
   phases: "Saved: phases", "Deleted: phases". A note's delete confirmation reads "Entry: empty →
   Deleted" even when the note has text (both servers).
7. **The floating + overlaps Edit phases** at 375 while scrolling past it (both servers).
8. **"partial" on Averages** (six weeks of 1–6 days, an outlined tag) duplicates the "N/7" next to
   it. On its own it could read as "incomplete data" rather than "fewer weigh-ins". Timeline no
   longer uses the word. The chart wasn't seen dashing a point in this run, because the current
   week had 7 days. Wording left open, as the brief says.
9. **200% text on a 375 phone still overflows** by about 50px, so the page can be dragged
   sideways and right edges are clipped (`10f-shots/phone-200pct-history.png`). Measured with
   text-node rects, two sources remain on after:
   - the summary's "This week avg" title, which `61ad1644` ("summary titles stay on one line",
     after 10E) set to `nowrap`;
   - Timeline week ranges that cross a year, such as "Dec 29, 2025–Jan 4, 2026", which don't wrap.

   Before overflowed further (496px of layout against after's 425px), mostly from History's
   rows, so this is better than before, not a regression. 10E's "scrollWidth is now 375" holds
   only without mobile emulation: with `isMobile` the layout viewport widens to fit the overflowing
   text.

## Suggestions (not built)

Design hypotheses for the owner. None of these are implemented.

- In the empty state, make "Log your first weigh-in" the primary action and keep Import from notes
  as the secondary one.
- Say "the + button" in the empty-state help, or give the + a visible "Add" label while the
  account is empty.
- Make the chart header's phase name open the read-only phase detail (as the band does), with
  Edit phase there.
- Add the year to Averages rows, Entries dates and phase-start cards when it isn't this year,
  matching Timeline.
- Make the Undo toast name what it undid for phases ("phase Test cut"), and have a note's delete
  confirmation quote the note's first line.
- Let summary titles wrap again at large text sizes only (for example from 150% up), and let a
  year-crossing week range break after its dash.
- Drop the Averages "partial" tag, or use "N of 7 days" wording as Timeline does, once the owner
  settles the term.

## Regressions found

None, by the brief's definition (works on before, broken on after). Each candidate was checked
on before first:

| Candidate | Before | Verdict |
|---|---|---|
| 200% phone overflow from summary title and year-crossing ranges | Overflowed more, from other rows | Not a regression. Two new sources are listed above for the owner. No fix, since it would undo an owner-requested style from `61ad1644`. |
| + needs two taps | One tap | Intended (owner's 10D decision) |
| State resets on group member switch | Same | Not a regression |
| Toast covers sheet; "Saved: phases"; "Entry: empty" | Same | Pre-existing |
| No year on Averages and Entries | Same | Pre-existing |

So no code fix was made, and no fix test was needed. The fixture regression test guards history
integrity from here on.

## Before/after comparison

| | Before (`7451e78c`) | After (`7d970b7e`) |
|---|---|---|
| Weigh-ins, weeks, notes, phases, breaks shown | 707 / 104 / 10 / 4 / 5 | 707 / 104 / 10 / 4 / 5 |
| Averages rows and N/7 | match fixture | match fixture (identical) |
| Entries rows, order both ways | match fixture | identical |
| Timeline order, newest first | weeks ✓; a day's two notes in reverse writing order | weeks ✓; a day's notes in writing order |
| Note repeating its weigh-in's note | shown twice | shown once |
| Current complete week in Timeline | "7 of 7 days · partial" | "7 of 7 days so far" |
| Year on old Timeline weeks | none | "Jun 9–15, 2025" |
| Notes byte for byte | 33/33 | 33/33 |
| Export (markdown and CSV) | — | byte-identical to before |
| Log a weigh-in | 3 actions | 4 actions |
| Add a note | Timeline only, button by History | any view, from + |
| Break detail on chart | no edit | Edit break |
| 200% text at 375, layout width | 496px | 425px |
| Group member switch keeps state | no | no |
