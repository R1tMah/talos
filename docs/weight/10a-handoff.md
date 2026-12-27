# 10A: Weight view hierarchy, audit and handoff

What the Weight tracker does today, what 10A changed, and the contract 10B–10E build on.
Written 2026-12-27 from the source on `prestaging` at `f629d6d`, before and after 10A.

## Where Weight lives

- **Standalone:** `/tabs/weight` renders `WeightScreen`. `/tabs/weight?tab=lifts` redirects to
  `/tabs/lifts`: Lifts became its own tracker in `1fa8fe8` and shares no screen code with Weight.
- **In a group:** `/tabs/group/[id]` renders the same `WeightScreen` through `GroupMember`
  (`app/tabs/group/[id]/GroupMember.tsx`). Nothing is forked, so every change to Weight shows in
  both places. A Weight/Lifts group is two separate screens behind the group's switch.

## Existing interactions (audited before changing anything)

Header: Import (paste a notes-app weight note), Archive, Export.
Empty state: "No weigh-ins yet" card with Import from notes.

Summary strip: the latest single weigh-in with its date, this week's average and last week's
average, each with "N of 7 days". Weeks are Monday–Sunday from `weekStart`, on the 4am logical
day (`logicalToday`).

Chart (`WeightChart`), weekly averages only, never daily points:
- Hover (mouse) or tap and drag (touch) selects the nearest week; leaving with the mouse goes
  back to the latest week. Touch selection stays where it was left.
- The header names the selected week, its phase and its average. Tapping the phase name opens
  that phase for editing.
- Phase bands alternate shades, labelled when the name fits. Break bands are dashed and
  highlight under the pointer, with the break's label and dates below the chart.
- Days with a note get a dot on the baseline. The current, partial week's point is dashed.
- Under two weeks of data: "Two weeks of data needed for a chart."

Under the chart: a Break legend, Phases (the phases list sheet: add, edit, delete, with
calorie and protein targets that Nutrition uses) and Add break (start, optional end, label).

Record views, a three-way switch that changes only the list below, never the chart:
- **Log** (now Timeline): week cards built by `buildWeightLog`, with each week's weigh-ins,
  notes, breaks that start that week, and phase cards where a phase begins. Tap a weigh-in, note,
  break or phase to edit it. Add note. Weeks are numbered by logged weeks, so a gap doesn't
  advance the count (the owner's notes count the same way, and the export uses those numbers).
- **Weekly** (now Averages): one row per week, with the average, days out of 7, break tags and
  "partial" on the current week.
- **Daily** (now Entries): every weigh-in with its note, break dividers, tap to edit, swipe left
  to delete, an add row when empty.

Writes: add weight (the floating + button, which prefills the latest weight and today), edit
and delete; a save on a day that already has a weight asks before replacing it. Every write
goes through `weightApi` / `notesApi`, so Undo, the actions log and RLS apply. Nothing in 10A
touched writes.

## Confirmed gaps and hypotheses

The recording review's observations, checked against the source:

| Observation | Finding |
|---|---|
| The sort label contradicts the order | **Confirmed bug, also on prod.** Log's heading said "Oldest first" while `WeightLog` reversed the list to newest first. There was no sort control at all; the label was left over from before the reverse. |
| Log / Weekly / Daily sounds like chart granularity | **Confirmed by the code**: the switch sat under the break bar with no heading, and the chart never changes with it. |
| Week numbers dominate the dates | **Confirmed**: "Week 23" was the card's label and the date range was faint beside it. |
| Selected view is hard to see | **Confirmed in the tokens**: the pressed pill is `--surface-3` on `--surface` (`#2a2350` on `#1a1535` dark, `#e8ebef` on white light) with no other cue. |
| Chart actions aren't self-evident | **Confirmed**: hover, drag and the tappable phase name had no visible hint. |
| Phase and break controls have unclear meaning | **Partly**: the chart's phase shading had no legend entry, and "Phases" read as a label rather than a button. What a break means (display only: no average changes) is still explained nowhere on screen. Left for 10B–10E. |
| Latest vs averages blur together | **Hypothesis, now addressed**: the labels were "Latest", "This week", "Last week". |
| Mobile behaviour, empty states | **Not verified by the review.** Checked by 10A on the prestaging server (see the bottom). |

Also found, not changed: "partial" means two things. The Averages view tags every week with
fewer than 7 weigh-ins (the `weekly_weights` view's flag), while the Timeline marks only the
current week. A candidate for 10B–10E.

Also found and fixed: in the Entries list, a break that ended on a day with a weigh-in put its
divider on the wrong side of that weigh-in (`localeCompare` sorts `~` before digits).

## What 10A changed

- Summary: **Latest weigh-in** (weekday and date), **This week avg** and **Last week avg**, each
  average with its real day count and its date range ("3 of 7 days · Dec 21–27").
- Chart: the header names the selected week by its dates ("This week" for the current one)
  instead of "Week of". While nothing is selected, a quiet line under the chart says how to
  explore it ("Tap or drag across the chart to see a week; tap its phase to edit it").
- Legend: Phase (shaded) and Break swatches. "Phases" is now **Edit phases**.
- History section: a **History** heading over the switch, with **Timeline / Averages / Entries**,
  one plain sentence under it saying what the current view lists, and a **Sort · Newest first**
  button that flips to **Oldest first** for all three views. The button always names the order
  on screen now; it doesn't persist across visits.
- Timeline cards lead with the date range; "Week N" is small and secondary, with a tooltip
  saying it counts only weeks with weigh-ins. The Averages view shows the full range per week.
- The current view's pill gets an edge and heavier type, scoped to Weight (`.weight-history`).
  The shared `.seg` is unchanged: making it global is a separate, coordinated change.

No data model, database, export, Home, group or Lifts change. The export still writes the
owner's oldest-first, week-numbered format.

## File ownership for 10B–10E

Shared with other trackers: change only with coordination.

| File | Used by |
|---|---|
| `components/ui.tsx` (`Segmented`, `SectionTitle`, `Fab`, `Tag`) | every screen |
| `components/DataTable.tsx`, `components/FormSheet.tsx`, `components/StatCard.tsx` (`SummaryStrip`) | every data tracker |
| `app/globals.css` `.seg`, `.strip`, `.legend`, `.chart*`, `.break-*` | `.chart*` is also used by the Lifts chart; check with `rg` before editing |
| `lib/date.ts`, `lib/breaks.ts` | everything dated |
| `app/tabs/group/[id]/GroupMember.tsx` | all groups |
| `lib/weightData.ts`, `lib/weightLog.ts` | export, chat, MCP and the weekly email read the same data and text format |

Weight's own, safe for one 10x branch at a time (say which in the brief, so two don't collide):

| File | What |
|---|---|
| `components/WeightScreen.tsx` | the page: summary, chart slot, legend, History section, sheets |
| `components/WeightChart.tsx` | chart, selection, header, hint |
| `components/WeightLog.tsx` | Timeline cards |
| `components/PhasesSheet.tsx` | phases list and editor |
| `lib/weightViews.ts` | view values, labels, one-line explanations; sort order type |
| `lib/orderWeightLog.ts`, `lib/weightDailyItems.ts` | Timeline and Entries order |
| `lib/weightSummary.ts`, `lib/weekRange.ts` | summary numbers, "Aug 24–30" ranges |
| `.weight-history*`, `.phase-swatch` in `app/globals.css` | Weight-only styles |

`WeightScreen.tsx` is the likeliest conflict: it holds every sheet. A branch that adds a sheet
or a section should put it in its own component file and add one line to the screen.

## Integration contract

- **Week identity:** a week is its Monday as an ISO date (`"2026-12-21"`), from
  `weekStart(date)`. "This week" is `weekStart(logicalToday())`. The `weekly_weights` view and
  `WeekRow.week` use the same key, and `LogItem` weeks carry it as `start`. Never key on the
  Timeline's "Week N": it shifts when an earlier gap week gets a weigh-in.
- **Selected view:** `WeightView` = `"timeline" | "averages" | "entries"` in
  `lib/weightViews.ts`. Labels may change; values may not. State lives in `WeightScreen`
  (`useState`, default `"timeline"`, not in the URL, not persisted).
- **Order:** `WeightOrder` = `"newest" | "oldest"`, one value for all three views, default
  `"newest"`, held in `WeightScreen`. Lists get their order from `orderWeightLog` and
  `weightDailyItems`; the Averages view reverses `weeks` (newest first as loaded).
- **Chart selection:** internal to `WeightChart` today, as an index into its oldest-first points,
  with `null` meaning the latest week. Work that links the chart to the list (for example,
  scrolling to the selected week) should lift it to `WeightScreen` as the selected week's Monday
  (`string | null`), never the index, and pass it down as props.
- **Units:** pounds, one decimal, everywhere on screen.

## Verification

- Unit tests: `tests/unit/weightHistory.test.ts` covers Timeline and Entries order (both
  directions, break dividers including a same-day break), the summary (latest kept apart from
  averages, real counts, empty weeks, no data) and the view labels. Each order and count test
  was broken on purpose and failed.
- Browser: see the coordinator's report for the prestaging walkthrough at desktop and phone
  widths. Still pending: a real phone (touch drag on the chart, swipe to delete), the light
  theme, and an account with no weigh-ins.
