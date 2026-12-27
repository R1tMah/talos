# 10D: Weight creation and editing audit

Every way to add, edit and delete a Weight record, before 10D changed anything. Read from the
source on `prestaging` at `8dd1bb8` (2026-12-27). The group view (`/tabs/group/[id]`) renders
the same `WeightScreen` through `GroupMember`, so every path below is identical there; a
Weight/Lifts group only adds the group's switch above it.

## What each record is

| Record | Table, write functions | What it is in the code |
|---|---|---|
| Weigh-in | `weights` via `save_weight`, `update_weight`, `delete_weight` | One weight per day (the logical day). A save on a day that already has one comes back `conflict`, and the screen asks before replacing it. Carries an optional one-line note (`weights.note`). Feeds every number: the summary, the `weekly_weights` view, the chart. |
| Note | `notes` with `kind = 'weight'`, via `add_note`, `set_note_body`, `delete_note` | Free text on a date, stored exactly as typed (no trim). Any number per day. Shown in Timeline only (attached to that day's weigh-in, or on its own). Never private-journal sealed (`setBody` is called without a kind). |
| Phase | `phases` via `add_phase`, `update_phase`, `delete_phase` | A dated span (open end = ongoing), with an optional name (the chart label), calorie target, protein target and description. Shaded as a band on the chart and a "Phase starts" card in Timeline. The targets are Nutrition's: `live_targets_for` picks the phase covering a day, else Settings. A change re-stores targets from today on (`targets_changed` trigger); days already logged keep the targets they had. Phases can't overlap (`overlap` result); adding one after an ongoing phase ends that one the day before. |
| Break | `breaks` via `save_break`, `update_break`, `delete_break` | A dated span with a label (open end = through today). **Display only, verified:** `weekly_weights` groups `weights` alone, `weightSummary` takes entries and weeks only, and no Nutrition or target function reads `breaks`. It shows as a dashed band on the chart, a Timeline record, an Entries divider, an Averages tag, in the export text and in the connector's week overview. |

## Every path (before 10D)

| Where | Weigh-in | Note | Phase | Break |
|---|---|---|---|---|
| Floating + | **Add**, prefilled with the latest weight and today | – | – | – |
| Under the chart | – | – | **Edit phases** (list sheet: add, edit) | **Add break** |
| Chart | – | – (dots on days with a *weigh-in* note only) | Phase name in the header and the detail's **Edit phase** open its form | Break detail: dates and label, **no edit** |
| History heading | – | **Add note**, Timeline view only | – | – |
| Timeline | Tap the row or its note: edit | Tap the text: edit | Tap the card or description: edit | Tap the row: edit |
| Entries | Tap the row: edit; swipe left: Delete (no confirm, Undo toast); empty list: Add | – | – | Tap the divider: edit |
| Averages | – (rows open the week in Timeline) | – | – | – (tags only) |
| Import (header, empty state) | Bulk from a pasted note | – | – | – |

Delete and confirmation:

| Record | Delete from | Confirmation | Undo |
|---|---|---|---|
| Weigh-in | its edit sheet; Entries swipe | sheet: "Confirm delete" with the values; swipe: none | yes (`weights` is undoable) |
| Note | its edit sheet | "Confirm delete" (the textarea isn't summarised, so it reads "Entry → Deleted") | yes (`notes`) |
| Phase | its edit form | "Confirm delete" | yes (`phases`) |
| Break | its edit sheet | "Confirm delete" | yes (`breaks`) |

Every edit asks "Confirm changes" with old and new values; every add saves straight away. All
writes go through the database functions, so the actions log, Undo and RLS apply.

## Findings

- **Four add buttons in three places**, and Add note shows only on Timeline, so from Entries or
  Averages there was no way to add a note, phase or break near the list.
- **Nothing on screen said what a phase or break is.** The Phases sheet explained targets; a
  break's meaning (no average changes) appeared nowhere.
- **The chart's break detail had no way to edit the break**, while the phase detail did.
- **Standalone notes got no chart dot.** `noteDays` came from weigh-in notes only, so a note
  added with Add note never showed on the chart.
- **"Swipe left to delete"** was the only delete hint in Entries, and false with a mouse in the
  sense that nothing showed it; the sheets' Delete was undiscoverable from the list.
- **Note textarea**: the shared `textarea.input` has `min-height: 120px` and no `rows`, about
  four lines. Text is kept exactly (`trim: false`, saved as given). Timeline shows it with
  `white-space: pre-wrap`, so line breaks survive; the chart's phase description too. The
  Entries row shows a weigh-in's own note on one line with an ellipsis, by design (a preview);
  a weigh-in note is a single-line input, so it can't hold a line break typed in the app.
- **A note's date can't be edited.** `set_note_body` takes only the body; the only note
  function that takes a date is `update_journal_entry`, which is for journals (it re-files kind
  and journal and seals the text). 10D leaves date editing out rather than misuse it.
