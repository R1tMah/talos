# 10E: Weight across screen sizes and input methods (audit)

Written 2026-12-27. The audit ran on `prestaging` at `8dd1bb8`, with 10A–10C merged and 10D still
on its own branch. Fixes are on `10e-weight-responsive`.

## How it was checked

A headless Chromium driven by Playwright ran against http://localhost:3100 (prestaging, using
staging's demo owner data: 15 weeks, two phases, one break, notes) and then against the branch.
The browser never saved anything.

- **Widths:** 375 × 812 with touch, 768, and 1280. **Large text:** the root font at 32px
  (200%), at 375 and 1280. The app's own Text size setting goes up to 125%, so 200% stands in
  for iOS text zoom. Browser zoom at 200% on a 1280 screen gives a 640px viewport, which uses
  the phone/tablet layout.
- **Overflow:** the page's `scrollWidth` against the viewport, and every element inside `main`
  that crosses an edge.
- **Targets:** the box of every button, input and focusable element, plus the 44px `::after`
  hit areas that `.btn-sm` already had.
- **Focus:** each Tab stop in Timeline, Averages and Entries at 375 and 1280. For each one, the
  check recorded whether a focus ring was drawn, whether a clipping ancestor cut it off, and
  whether the tab bar, the floating +, the Latest pill or the jump note covered it.
- **Inputs:** arrow keys, Escape and tap on the chart, plus the `aria-live` readout. Also Edit
  phases and Add break opened by keyboard and closed with Escape (where focus and scroll end
  up), Sort, and a folded week opened with Enter.
- **Regression:** Lifts, Nutrition and the group's Lifts member, prestaging against the branch,
  at 375 and 1280, for column width and appearance.

The review behind 10E used a desktop recording. Each of its suggestions was treated as a
hypothesis and is marked below as confirmed or not.

## Findings

Status: **fixed** (on this branch), **left** (with the reason), **owned elsewhere** (who).

### Overflow and wrapping

| # | Finding | Status |
|---|---|---|
| O1 | At 375 with 200% text the page scrolled sideways (`scrollWidth` 484 on a 375 screen). Four rows didn't wrap: the legend with Edit phases and Add break, History's Go to and Sort, the Timeline / Averages / Entries switch (three equal columns that are too narrow for "Averages" at 32px), and the about line with Add note. | **Fixed.** Each row wraps. The switch keeps three equal pills while they fit and wraps the one that doesn't. `scrollWidth` is now 375. |
| O2 | Timeline rows at 200% text: the 7.25rem date column takes ~232px of a ~280px card, which pushes "185.0 lb" past the card's edge. | **Fixed.** A container query on the week card stacks the date over the weight when the card is narrower than 13rem. At normal size and at 125% on a 375 phone the rows look as before. |
| O3 | "Weight" in the header broke mid-word ("We / igh / t") at 200% text, because the shared header lets the title shrink to zero width. | **Fixed for Weight** with a Weight-only rule: the title keeps its word and the header buttons wrap below it. The same problem affects every screen's header (shared `.header h1`), so it should be fixed globally. |
| O4 | No overflow at 375, 768 or 1280 at normal size, or at 1280 with 200% text. | No change needed. |

### Small or low-contrast text

| # | Finding | Status |
|---|---|---|
| T1 | Chart axis values, dates under the axis and phase names are drawn at a fixed 10px in the SVG, so they stay 10px when the rest of the page grows with the Text size setting or text zoom. | **Fixed.** The labels and the space kept for them scale with the root font size (`chartTextScale`), and the plot keeps its 156px height. At the default size the chart is pixel-identical to before. |
| T2 | The Phase / Break legend under the chart was 11px (`--t-2xs`). | **Fixed:** 12px (`--t-xs`), Weight only. |
| T3 | Contrast of the units ("lb"), the axes, the legend, date ranges, the unselected Timeline / Averages / Entries options and the hint lines. These use `--text-2` / `--text-3`, which prestaging's "text is white" change (merged into this branch) made solid. Before that change they measured about 7:1 on the dark surface (`#a49ebb` on `#1a1535`) and about 5.6:1 in light. | No change needed: they pass AA at both stages. |
| T4 | The summary's sub-lines ("1 of 7 days", the dates) are 11px, in the shared `SummaryStrip`. | **Owned elsewhere** (shared component). They grow with the Text size setting. |
| T5 | "Week N" on Timeline cards is 11px. Its explanation ("Counts only the weeks you weighed in") is a `title` tooltip, which needs a mouse to read. | **Left.** It's secondary by design (10A/10C): the dates lead the card. Its meaning is in the 10A handoff, and the number matches the export. A visible explanation belongs in a copy decision for the owner. |

### Touch targets under 44px

| # | Control | Was | Status |
|---|---|---|---|
| S1 | Phase name in the chart header (opens the phase) | 51 × 18 | **Fixed:** 44px hit area, looks the same |
| S2 | Chart range (3 months / All…) | 26px + 16px hit = 42 | **Fixed:** 44 |
| S3 | Timeline / Averages / Entries | 34 (42 track) | **Fixed:** 44 hit area, same pill |
| S4 | Timeline weigh-in and break rows | 26 tall | **Fixed:** 44 hit area. Notes below a row are stacked above its hit area, so a tap on a note still opens the note. |
| S5 | Phase-start card heading | 19 tall | **Fixed:** hit area fills the card's padding |
| S6 | Note text (tap to edit), Show more | 18 / 26 | **Fixed:** 26 / 44 hit areas. A one-line note stays under 44 so it doesn't overlap its neighbours, but it sits next to its row's 44px target. |
| S7 | Go to date field | 32 tall | **Fixed:** the label around it is a 44px target, and the field looks as it did |
| S8 | Import, Edit phases, Add break, Sort, Add note (`.btn-sm`) | 32 visible | Already 44 through the shared `.btn-sm::after`. No change needed. |
| S9 | Close × in the chart detail | 28 + 16 = 44 | No change needed (10B) |

### Focus

| # | Finding | Status |
|---|---|---|
| F1 | **Focus hidden behind fixed controls.** Tabbing down the page left the focused control under the tab bar or the floating + on 20 of 61 stops in Timeline and on every History control at 375. Examples: Go to, Sort, the view switch, weigh-in rows, week headers. The browser scrolls a focused element only just into view, and the fixed bars cover that edge. | **Fixed.** While Weight is on screen the page keeps scroll padding for the tab bar plus the + at the bottom, and for the jump note at the top. Re-run at 375 and 1280 in all three views: nothing covered. |
| F2 | **Focus ring invisible on Averages and Entries rows.** The shared ring sits 2px outside the row, and each row is inside the swipe frame, which clips its overflow, so the ring was cut off completely. | **Fixed for Weight:** the ring is drawn inside the row. Every other `DataTable` with swipe rows has the same problem: **owned elsewhere** (shared `.swipe` / `.tr`). |
| F3 | Go to date: once Tab reaches the field's calendar button, Chrome drops the ring from the field. | **Fixed:** the field keeps its ring while focused. |
| F4 | All other controls (chart plot, range, detail actions, week headers, notes, Show more, phase cards, Sort, Latest) draw the accent ring. | No change needed. |

### Hover-only information

| # | Finding | Status |
|---|---|---|
| H1 | Chart selection. 10B made hover preview only, with click, tap and the arrow keys selecting. Checked: Left/Right step weeks, Escape clears and returns focus to the plot, and a tap selects. The readout under the chart is an `aria-live="polite"` region that announces each change. | No change needed. |
| H2 | Break and note-dot names on the chart are SVG `<title>` (hover). | No change needed. The same break opens on tap and is listed in the selected week's detail, and note days are in Timeline. |
| H3 | Averages "partial" and break tags: a break label that's too long is cut off visually, and its full text is a `title`. | **Left.** The full label is in the break's Timeline row and in its editor. |

### Fixed and sticky controls over content

| # | Finding | Status |
|---|---|---|
| X1 | Last rows, long notes and row actions at the bottom of History: the screen's bottom padding (tab bar + 96px) leaves 24px between the last row and the top of the floating +, at both widths and with 200% text. | No change needed. Checked with 15 weeks, a long phase description and notes. |
| X2 | While scrolling, the + covers the right edge of whatever row passes under it (Entries' lb column, Averages' tags). | **Left.** That's how a floating button works: the row scrolls out from under it, and F1 keeps keyboard focus clear. The + itself belongs to 10D. |
| X3 | The Latest pill (centred) and the + (right) never overlap: at 375 with 200% text the pill is ~110px wide around the centre and the + starts at 303px. | No change needed. |
| X4 | Opening and closing Edit phases and Add break by keyboard: focus returns to the button that opened them and the scroll position doesn't move (shared `useSheetFocus`). | No change needed. |

### Wider screens (10E-01)

| # | Finding | Status |
|---|---|---|
| W1 | At 1280 the column is 560px, so the chart's plot is ~490px wide, with wide empty margins. | **Fixed.** At 1024px and up, Weight's column is 760px: the chart gets ~690px and more date labels, and History rows have room. In a group the strip above (title and Weight / Lifts switch) widens with it, only while Weight is showing, so they stay aligned. The + moves with the column edge. Phones and tablets (under 1024px) keep 560px. |
| W2 | Chart and summary side by side was considered and not built. Weight's sections are siblings in one column, so it would need a restructure of `WeightScreen.tsx`, which 10D is editing in parallel. Without a sticky chart column it also wouldn't keep the chart in view while reading History. | **Left.** A candidate for later, once 10D has merged. |

### Swipe vs desktop (10E-04), for 10D

| # | Finding | Status |
|---|---|---|
| D1 | Entries: delete is swipe-left only, which a mouse or keyboard can't do. The "Swipe left to delete" hint is shown on desktop too. Delete is still reachable by opening the row (Enter or click) and using the sheet's Delete. | **Owned by 10D** (desktop edit/delete affordances, the hint). |
| D2 | Timeline rows have no inline edit or delete control. Tapping, clicking or pressing Enter on a row opens its editor, which works by keyboard and touch. | **Owned by 10D.** |
| D3 | The floating + and the Add menu: their focus order and overlap need re-checking once 10D lands. 10D wasn't on `origin/prestaging` when this branch merged it. | **Owned by 10D**, to re-check at integration. 10E's `.weight-screen .fab` rule only moves the + to the wider column's edge on desktop. If 10D replaces `.fab`, its new control needs the same `right` at ≥1024px. |

## What 10E changed (all scoped to Weight)

- `WeightScreen.tsx`: one line, the `weight-screen` class on Weight's `<main>`.
- `WeightChart.tsx` and `lib/chartTextScale.ts`: chart labels and their padding scale with the
  text size. `placePhaseLabels` and `dateLabelIndexes` take an optional `scale`.
- `app/globals.css`, one 10E block after `.phase-swatch`. Every selector there hangs off
  `.weight-screen`, `.weight-history`, `.weight-week` / `.weight-rec` / `.weight-note` (Weight's
  Timeline) or `.weight-chart-*`. There are two cross-screen selectors, and both are gated on
  Weight: `html:has(.weight-screen)` for the scroll padding, and `.group-strip:has(+
  .screen.weight-screen)` for the strip width.
- No shared component, token, `.seg`, `.chart*`, `.legend` or `.strip` rule changed.

## Still to check by hand

A real phone (touch drag on the chart, the iOS date picker on Go to, iOS text zoom), the light
theme, a screen reader, and the + / Add menu after 10D lands.
