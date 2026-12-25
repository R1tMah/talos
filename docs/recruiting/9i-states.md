# 9I-04: counts, statuses, dates, duplicates, states, accessibility, layouts

One row per check: **verified** (by a test or a screenshot), **fixed** (on this branch), or
**open** (with a repro). Done 2026-12-25 on `prestaging` at 6e5bbe3.

## How the screens were checked

Every Phase 9 screen was screenshotted at 390×844 (phone) and 1280×900 (desktop) in three states,
with headless Chrome driven by Playwright from outside the repo. The same run checked the
accessibility rows below.

- **Filled**: the recruiting tables are answered inside the browser from a made-up account. It
  has six applications across stages, two saved roles, five events (scheduled, held and
  canceled), five prep entries, three contacts with follow-ups and two documents. No real
  records appear on those screens. Home's other cards show whatever the account behind the
  server has.
- **Empty**: the same tables answer with no rows. A new account's seeded statuses and activity
  types are kept.
- **Failed**: the same tables answer with a server error.

Nothing was written. Every request other than a GET was answered in the browser with an error,
or aborted. The exceptions were five read-only RPCs the app shell needs (`is_owner`,
`targets_for`, `api_budget`, `chat_days`, `owner_user_overview`). The before shots ran on
http://localhost:3100. The after shots ran on this worktree's dev server, pointed at the same
project as 3100. Shots and JSON reports are in `.builder/shots/`, which is gitignored.

Routes: Home, `/tabs/recruiting` (overview), Applications, a job page, a saved role's page,
Callbacks, an event's page, Preparation, Contacts, a contact's page, Resume, the bullet bank and
Documents.

## 1. Effort and outcome counts

| Check | Result | How |
|---|---|---|
| Applied per period, held events and prep entries agree across Home's cards, the overview's summary, Callbacks and Preparation | verified | `tests/unit/recruitingCountsAgree.test.ts` feeds one set of tables to all four loaders (`loadRecruitingCounts`, `loadPeriodCounts`, and `loadPeriodMetrics` for Callbacks and Preparation). The fixture has removed callbacks, events and entries, period edges, an unmarked scheduled event and a closed application applied this week. Breaking `appliedIn`'s lower bound, or counting non-held events, fails it. |
| Active by stage agrees between Home and the Applications chips | verified | Home reads the `opportunities_v1` view. The Applications list builds opportunities in TypeScript (`opportunitiesFrom`). `scripts/check-counts-agree.mjs` replays every migration in PGlite and gives one account custom, removed and stageless statuses, a stage the user chose, and saved, dismissed, removed, closed and accepted records. It checks that the view and the list read the same opportunities, stages, days applied and applications. Changing one applied day in the adapter fails it. |
| Filled screenshots agree with hand counts | verified | Overview: 2 sent this week. Home: 6 sent all time, 1 interview held, 3 prep entries, 2 h 5 min this week. Applications chips: Open 6 · Saved 2 · Applied 1 · In progress 3 · Closed 2. |
| Callbacks' summary strip on a database without events | open (known) | It still reads `callback_counts`, which counts every live callback, not held ones. Home counts held ones. `home-metrics.md` lists this under "Not switched", along with the weekly email and MCP's counts. It only shows where 9E's tables are missing (prod until 9E ships). |

## 2. Current and past status

| Check | Result | How |
|---|---|---|
| Changing status keeps the history | verified | `statusHistory.test.ts` (9B) covers saved, applied, changes, undone changes and renames. |
| "Applied" uses the day applied, whatever the status is now | verified | `recruitingCountsAgree`: an application closed since it was sent still counts as sent this week, and isn't active. |
| Held counts use the event's status; active and offers use the current stage | verified | `recruitingCountsAgree` and `overviewHomeCounts`. |
| Removed records are left out the same way everywhere | verified | Removed callbacks, event rows and prep entries count nowhere (`recruitingCountsAgree`). Removed applications and dismissed saved roles aren't opportunities in either the view or the list (`check-counts-agree`). A callback whose event row was removed reads by the old-callback rule on every screen. |
| A removed status | verified | Its applications keep the word, show as "no stage yet" and still count as active (`check-counts-agree`). |
| Archived contacts and activity types | verified | An archived contact's follow-up isn't in the overview's Upcoming (`recruitingOverview.test.ts`). An archived activity type's entries still count in Preparation's totals, as they are still listed. |

## 3. Dates and times

| Check | Result | How |
|---|---|---|
| Week, month and 30-day periods across DST, in zones whose clocks jump at midnight (Santiago, Havana), half-hour moves (Lord Howe) and leap days | verified | `tests/unit/recruitingDates.test.ts`. Switching `addDays` to millisecond arithmetic fails it in four zones. |
| Applied day by the 4 AM rule, on the device and on the server (Chat, MCP) | verified | `recruitingDates.test.ts`: 1:30 AM on the night clocks fall back (it happens twice) is still the day before. The server's day in the user's saved zone is right for Kolkata and Los Angeles. |
| Follow-up wording ("Due today", "Overdue, Dec 20") | verified | `recruitingDates.test.ts`: a follow-up due on the 20th is "Due today" at 1:30 AM on the 21st and overdue from 4 AM. Due dates are days, not instants, so the device's zone doesn't move them. |
| Interviews | verified | Covered by 9E (`interviewTimeZones.test.ts`), not repeated here. |

## 4. Duplicate capture

| Check | Result | How |
|---|---|---|
| Same link typed, from CSV or from the extension: flagged as exact, never merged | verified | `captureContract.test.ts`, "duplicates are flagged the same way on every path". CSV still imports a flagged row, and the extension writes nothing until the user answers. |
| Same job from Chat or MCP: flagged, saved beside the first only after a yes | verified | `captureContract.test.ts` (9G-04). Chat warns, MCP asks, the inbox banner says so, and a failed duplicate read never saves silently. |
| Same link from Chat or MCP | open (by design) | Neither takes a link, so they match by employer and role only. Repro: save `https://jobs.example.org/8841` as "St Mary's · RN" in Applications, then tell Chat "applied to St. Mary's Medical Center for Registered Nurse". The names don't normalize to each other, so nothing is flagged. Accept this, or add a link argument to `add_application` (a 9G follow-up). |

## 5. Empty and failed states

| Screen | Empty (new account) | Failed load | Failed save |
|---|---|---|---|
| Overview | verified: Start here with three actions; "Nothing scheduled or due in the next two weeks" | verified: "Couldn't load the overview." + Retry | n/a |
| Applications | verified: "No opportunities yet" with what an opportunity is | verified: "Couldn't load Applications." + Retry | verified: the sheet stays open with the typed text and says "Couldn't save. Try again." |
| Job page / saved role | verified: a missing one says "Not found. It may have been deleted."; the back arrow is the way out | verified: "Couldn't load this data." + Retry | n/a |
| Callbacks | verified: "No events yet." + Add | **fixed**: said "Failed." Now "Couldn't load Callbacks." + Retry, with a test | verified: the sheet stays open, "Couldn't save. Try again." |
| Event page | **fixed**: said "Not found." Now "This event was removed, or isn't yours." with a link to All callbacks | **fixed**: said "Failed." with no retry. Now "Couldn't load this event." + Retry | n/a |
| Preparation | verified: "Nothing logged yet." | verified: "Couldn't load Preparation." + Retry | verified: the sheet stays open, "Couldn't save. Try again." |
| Contacts / contact page | verified: "No contacts yet. Add someone…" + Add contact; a removed contact links to All contacts | verified: "Couldn't load Contacts." / "Couldn't load this contact." + Retry | verified: the sheet stays open, "Couldn't save. Try again." |
| Resume / bullet bank | verified: each row says "None yet" or what to add first | **fixed**: the bullet bank said "Failed." Now "Couldn't load the bullet bank." + Retry. The Resume rows say "Couldn't load" and open a page that retries. | n/a |
| Status list (Edit statuses) | n/a | n/a | **fixed**: said "Failed." Now "Couldn't save. Check your connection and try again." |
| Home's cards | verified | **open**: see below | n/a |

**Open: one failed recruiting read fails every Home card.** `useHomeStats` reads everything in one
`Promise.all` and throws on any error, so with no earlier answer saved on the device, Weight,
Nutrition, Journals and every other card say "Failed", with no words or Retry. Repro: open Home
in a fresh browser while `opportunities_v1` (or `prep_entries`, or `interview_events`) returns an
error. 9H added those three reads to Home. This predates Phase 9's cards, but they widened it.
The fix gives recruiting its own failure state in HomeStats, which changes the stored cache's
shape (a version bump). That is more than a small fix, so it's left for a follow-up builder.

## 6. Accessibility

| Check | Result | How |
|---|---|---|
| Every input has a label | **fixed** | The audit found one gap: the event page's "Add an update" box, which had only a placeholder. The update, edit and reply boxes now have names. A re-run found no unlabeled field on any screen. |
| Every icon button has a name | verified | No unnamed control on any screen, phone or desktop. |
| Focus order | verified | Tabbing through the overview, a job page, a contact page, Preparation and an event page goes top to bottom. The one exception is Preparation's Edit button, which comes after its entry's text and notes, read first. |
| Folds work from the keyboard | verified | Every fold is a `<details>`. Enter opened and closed 23 of 23 folds on those five pages. |
| Focus is visible | **fixed** | The event page's debrief box had no focus ring (`all: unset` dropped it). It has one now. Text boxes show focus by their accent border. |
| Contrast, light and dark | verified | Every text element on the phone screens was measured against its background. None fell below 4.5:1 (3:1 for large text). The lowest was 4.66:1 in light and 5.84:1 in dark. Dark titles use a brushed-metal gradient, which this measure can't read. |
| 44px tap targets | **fixed**: the group strip's back arrow (Recruiting group) was 20×25, now 44×44, as on every other screen. The event page's debrief box was 24px tall, now 44. |  |
| 44px tap targets, remaining | open | These sit below 44px by design. Changing them is a design-system decision, not a 9I fix. (1) Segmented controls (period pickers, the Recruiting group's switch, List / Pipeline, Applications' filter chips) are 34px buttons in a 40px bar. (2) Preparation's Notes and Resources folds are 25px. (3) "Also search job descriptions" is a checkbox on a short label. (4) The Applications menu button is 40×40. Inline text links (a posting's address, "For St Mary's…") are exempt as inline links. |

## 7. Layouts

| Check | Result | How |
|---|---|---|
| No sideways scrolling | verified | Every route at 390 and 1280, in all three states. |
| Overview summary as a closed fold | **fixed** | The fold merge said the overview's summary became a closed fold, but it hadn't: the component arrived from 9H after the fold branch had started. Now it's a Disclosure like Preparation's and Callbacks', and its row reads "This week · Applications sent: 2 · Nothing logged · Offers now: 1". Tested in `overviewSummaryFold.test.ts`. |
| List / Pipeline | **fixed** | "Pipeline" touched its pill's edge at both widths. The words now have room, and the toolbar still fits one row at 390px. |
| Group card big number for one | open | "1 interviews held, all time" (also "1 personal entries"). `GroupCard` lowercases the row's label after the number for any value. Repro: a Recruiting group whose head row is Interviews held, with one held interview. A singular form belongs in that shared component, outside recruiting. |
| Contacts card on Home | open (minor) | The card has no rows, only its title, so in a two-column grid it leaves an empty box beside Preparation. Contacts has no metric rows by design (home-metrics.md). |
| Not app bugs | n/a | The round "N" button at the top right of the shots is Next's dev-tools indicator, dev only. The "negative time stamp" page errors on two routes are Next dev-mode timing noise. Neither reaches production. |
