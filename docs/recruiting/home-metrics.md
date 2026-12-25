# Home recruiting metrics (9H-04, 9H-05)

What the Applications, Callbacks and Preparation cards on Home count, and the Recruiting group
card when it shows their stats. Each definition is a pure helper in `lib/recruiting/metrics/`
(`countRecruiting` puts them together); the cards' rows come from `lib/recruitingCardRows.ts`,
so a number on two cards, or in a group, is one number. The overview screen and reviews reuse the
same helpers: its summary goes through `periodCounts`, as these rows do, so this week's
"Applications sent" there is "Applied this wk" here (`tests/unit/overviewHomeCounts.test.ts`).

**Effort and outcomes are separate rows.** Nothing here is a rate, ratio, score, streak or a sum
of the two, and a unit test checks the result has no such key.

## Periods

All periods are logical days (the 4 AM rule, `logicalToday`), both ends included.

| Period | Days |
|---|---|
| This week | Monday to Sunday of today's week (`metricPeriod("week")`, as Callbacks and Preparation use) |
| This month | The 1st to the last day of today's month (`metricPeriod("month")`) |
| Last 30 days | Today and the 29 days before it |
| All time | Every dated record. Events with no date (some imports) are in no period. |

## Metrics

| Row (card) | Kind | Definition |
|---|---|---|
| Applications sent, all time (Applications, big number) | effort | Opportunities with an application (`opportunities_v1.application_id`): one per live application. Closed ones count: they were sent. |
| Applied this week / in the last 30 days (Applications) | effort | Opportunities whose `appliedOn` falls in the period (`appliedIn`). One per opportunity, however many rounds. A saved job has no `appliedOn`, so it never counts. Removed and dismissed records aren't opportunities. |
| Applications by status (Applications) | state | Live applications by their status, in the user's words and order, at most four rows. Unchanged. |
| Active opportunities (Applications) | state | Opportunities whose current stage isn't `closed` (`activeOpportunities`), saved ones included. |
| Active opportunities by stage (Applications) | state | The same, one row per stage with any: saved, applied, assessment, interview, offer, and "no stage yet" for a status the user hasn't given a stage (contract §3: unclassified, never read as applied). |
| Offers now (Applications) | outcome (state) | Current stage `offer`, or `closed` as `accepted` (contract §5; offers carry no date). |
| Interviews held, all time (Callbacks, big number) / this month | outcome | Events of an interview kind (`eventKindStage`) dated in the period with status **completed** (9E §7, through `metricsForPeriod`). |
| Assessments taken, all time / this month (Callbacks) | outcome | The same for assessment kinds ('Assessment', 'OA'). |
| Recruiter screens held, all time (Callbacks) | outcome | The same for screen kinds ('Recruiter screen', 'Recruiter'). |
| Canceled this month (Callbacks) | outcome, apart | Events of any kind dated in the month with status canceled. Never counted as held. |
| Preparation entries this week / this month (Preparation, big number is the week) | effort | Live `prep_entries` dated in the period. |
| Time logged this week (Preparation) | effort | Sum of those entries' minutes; entries without minutes add none. |

Event status follows 9E: the saved status, or for an old callback with no event row, completed
when its day is today or earlier and scheduled when later (`eventStatusOf`, as SQL's
`callback_default_status`). A scheduled event whose time passed without being marked is **not**
counted as held. The user's own kinds count as "other" and have no row of their own.

On a database without 9E's tables (prod until it ships), callbacks are still read as events by
that rule, so the Callbacks rows are the same numbers, and Preparation has no rows: it stays a
card that opens its screen, as before.

## What changed for existing cards (2026-12-25)

- **Keys are kept.** No row key was removed or renamed, so saved picks (`public.home_cards`),
  group stats (`tracker_groups.rows`) and the picks carried from the old Recruiting card
  (`inheritLegacyPicks`) show the same rows as before. New rows are off on a customized card.
- **Callbacks counts held events, not every callback.** Before, `callback_counts` counted every
  live callback by kind: canceled, upcoming and unmarked ones too. The Interviews, Online
  assessments and Recruiter calls rows (keys `interviews`, `oas`, `recruiter`) now count held
  events of each kind, all time, and their labels say so: "Interviews held, all time",
  "Assessments taken, all time", "Recruiter screens held, all time". 'Assessment' and
  'Recruiter screen' (9E's neutral kinds) count with 'OA' and 'Recruiter'.
- **Applications' big number is unchanged** (every live application); its label is now
  "Applications sent, all time" and the card says "applications sent".
- **No new default rows.** Every row 9H added to Applications and Callbacks starts off, so an
  untouched card or group shows the rows it did before (`tests/unit/existingAccountHome.test.ts`).
  They're one tap away in Edit dashboard. Preparation, a card that had no rows, shows entries this
  week, time this week and entries this month where the database has its log (staging; not prod
  until 9E ships).

## Not switched

The weekly email, MCP's counts and the Callbacks screen's summary strip on a database without
events still read `callback_counts`. Switching them is outside 9H-04 and isn't trivial (the email
and MCP run on the server, with their own wording and tests).
