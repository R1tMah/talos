# TALOS — now

What's happening this week. Read it at the start of a task. The coordinator updates it in the
same push as each merge into `prestaging`, and after each promote or ship; builders don't edit
it. Last updated 2026-12-31 (after End of season; GitHub as an owner-only tab, the owner-only GitHub commits screen, pink text everywhere, the repo cleanup and the Chat tools split; the upright ⓘ fix, Home's ⓘ section descriptions, 11D Chat mobile layout, the group ⋯ menu alignment, clearer locked exports, and pink Home card numbers) from
branches, commits and `npm run builder -- status`. "(?)" marks what that couldn't settle. Tasks and briefs live in the
[development hub](https://talos-development-hub.niftysundae32.chatgpt.site/), whose phase
letters are the ones to use.

## In progress

- **9I** (migration, regression and beta validation): on `prestaging`: the privacy checks
  (9I-05, `docs/recruiting/9i-privacy.md`), the inventory of every Phase 9 migration and route
  (9I-01, `docs/recruiting/9i-inventory.md`), a read-only `snapshot-counts` tool for before/after
  record counts, and six persona test accounts for staging (`demo-seed --staging --persona all`,
  created on staging 2026-12-25; staging's sign-in is email code or Google only, so they sign in with the password on a local server running staging's code (`NEXT_PUBLIC_ONBOARDING=off`)), and 9I-04's checks
  (`docs/recruiting/9i-states.md`: counts agree across Home, the overview, Callbacks and
  Preparation; DST and midnight dates; failed loads say what failed with Retry). Next: the owner
  walks 9I-02 and 9I-03 on staging with the personas, then the usability sessions (9I-06).
- **All of Phase 9 (9A–9H) is on prod.** The batch was promoted and shipped 2026-12-25: `main`,
  `staging` and the promoted `prestaging` were all at `6e5bbe3`, with migrations through
  `20261225180100`. (?) Whether more 9G waves are planned.

- **Private journals** ("Keep my Seasons and journals private": optional end-to-end
  encryption of journal entries, their titles and Season text; passkeys with PRF only; recovery
  key with Copy and Save, viewable again in Settings; unlock once per device). Screens and core
  are both on `prestaging`, **with a migration** (`20261226093713_private_journals.sql`: two new
  key tables and a guard trigger on notes, seasons and season_notes that refuses readable text
  only for accounts with the mode on). So it can't run on 3100 or any local port: try it on
  staging after a promote. 3100 still walks the screens with the dev-only
  `?fakePrivate=off|locked|unlocked|unsupported|off-cancel`. With the mode on, Chat and end of day now save "Private journal entry" in Chat history
  instead of the words (code only). Also on `prestaging`, **with a second migration of its own**
  (`20261226231947_private_journals_forget_history.sql`, risky category 4: it rewrites the
  account's own rows, only when that account's device calls it): once encryption finishes,
  the readable copies left from before are erased (Undo history, past journal Chat messages),
  and deleted entries are encrypted from the device. Not caught: a one-shot `EOD:` with no
  journal part found, and unprefixed Chat filed elsewhere. The owner accepted that Undo can't go back past it, and that Undo
  right after turning it on refuses the re-saves. Not built yet: Future letters, turning it off.

- **End of day is the owner's alone for now** (on `prestaging`, no migration): anyone else
  has no Settings row, page or Chat button; their "EOD" / "EOD: …" gets "End of day isn't part
  of the beta yet." on the device and never reaches the server; `/api/eod` and Save EOD refuse
  them. Their saved questions and answers are kept.

## Next (proposed order)

1. Decide the remaining privacy gaps in PRODUCT.md: journal text in unprefixed Chat messages
   and one-shot `EOD:` messages. After 11A the model can't file to a journal, but unprefixed text
   still reaches it; 11A's options (confirm before filing career notes from unprefixed text; no
   model for unprefixed text for private-journal accounts or as an opt-in switch; a code check
   before sending) are in the 11A branch's `.builder/progress.md`. 9I-05 confirmed these are the only two paths, and that
   unprefixed Chat can file journal-like text verbatim as a callback debrief or LeetCode note,
   which the connector later returns to Claude (`docs/recruiting/9i-privacy.md`).
2. Finish 9I on what's already live: walk the flows on staging with the personas, fix what they find.
3. A staging-only password sign-in, so the personas can be tested on a phone (proposed, waiting on the owner).
4. 9I-05 follow-ups for the owner: the Applications export lacks Phase 9's fields (location,
   employment type, stage, linked documents); the document library has no export.

## Waiting on my review

- **End of season** (**two migrations**: `20261231130000_season_endings.sql`, a new table and an
  email switch column, no risky category; and `20261231130100_season_end_email_tick.sql` on its
  own, risky category 3: a new pg_cron job that emails every user). When the current season's end
  date passes it stays current with "Ended <date>" on Seasons and Home and a "Look back at <name>"
  link; the next app open shows a one-time recap (name and dates, the plan and updates verbatim,
  tracker counts and start → end values, no AI or scores) with Write a review, Start the next
  season (prefilled), Extend it and Not now. Moving the end date re-arms the recap and email.
  Email: name, dates and a link only, 9 AM local the day after the end date, within 7 days of it,
  skipped once the recap is seen, one nudge 7 days later; switch on Settings > Weekly email.
  Owner-only Settings > Simulate end of season walks the recap and previews or test-sends the email
  without writing; it works on 3100. Everything else needs staging after a promote.

- **GitHub tab** (owner only, **with a migration**, `20261231120000_github_tab.sql`: widens the
  archivable-tabs list, and `set_tab_archived` and the owner-only trigger now include `github`;
  categories 1, 6 (widening only) and 7, no backfill). On `prestaging`. GitHub is a tab
  (`/tabs/github`, Settings > Trackers under Life) with a Home card showing this week's commits;
  the tab shows past year / month / week, the last 30 days, counts by repository and recent
  commits, read live from GitHub with the server's `GITHUB_TOKEN` (nothing stored). Counts are
  default-branch commits only, so TALOS work shows after a ship. `/settings/github` redirects to
  the tab. Anyone else: no tab, no card, "isn't part of the beta", APIs 403. Tab and card show on
  3100, but hiding GitHub needs the migration, so try it all on staging after a promote.
  (?) Whether `GITHUB_TOKEN` is set in Vercel. The token finds no private repositories today.
  Separately, `check-counts-agree.mjs` fails on prestaging (calls `activeOpportunities` without
  `today`), so CI's db:checks will fail until it's fixed.
- **Repo cleanup** (no migration): on `prestaging`. Dead code and empty root files removed,
  `GEMINI.md` now points to CLAUDE.md, `noUnusedLocals`/`noUnusedParameters` on, copied
  formatters shared. One visible change: a weight note or phase description that is only spaces
  now saves as none. Owner's call: nothing sets the one-time arrival animation on the TALOS tabs
  page any more (its only writer lost its caller in b5c374e2), so either delete
  `useArrival`/`takeArrival` or have finishing onboarding set it again.
- **Chat tools split** (no migration, nothing on screen): on `prestaging`. `lib/agent/tools.ts`
  now only assembles the tool list; each tool and shared helper lives in `lib/agent/tools/`. A
  snapshot test pins what the model is sent, byte-identical before and after. Not yet smoke-tested
  in Chat against the live model.
- **11D Chat mobile layout** (no migration): on `prestaging`. The EOD button no longer floats over
  the conversation: it sits in a solid strip at the top, and messages scroll under the strip (the
  strip also backs the iPhone status bar, for everyone). The "Question waiting" pill no longer
  covers the latest receipt's Undo. Chat stays on the newest message when the message box grows
  (long message, saved spendings), the keyboard opens or a reply lands, unless you've scrolled up.
  Tracker chips grow with large text instead of clipping; with the keyboard up the "Tracker for
  your next message" line hides (still read to screen readers). Chips, their owner-only gate and
  EOD's gate are unchanged. Question waiting now also appears when the question is hidden
  behind the top strip or the message box (it shows only once the question is off screen). Checked in Chromium at 320–1280 px, both themes, 100–200% text; not
  on a real iPhone (keyboard and installed-app safe areas were simulated).

- **Locked exports say so** (no migration): on `prestaging`. Exporting journals or Seasons on
  a device that hasn't unlocked private journals now shows "This device is locked… Nothing was
  copied or downloaded" with an Unlock to export button that re-reads the export (on a
  tracker's Export sheet and in Settings > Export, where it lists which sections are locked and
  still offers Copy without them). Before, it said only "Failed" or "Couldn't load". Needs
  private journals on, so it only shows on staging after a promote.

- **Pink Home card numbers** (no migration): on `prestaging`. In dark mode, each Home card's big
  number and its unit are pink, and the cards get To apply's pink border. Light mode is unchanged.

- **Group ⋯ menu alignment** (no migration): on `prestaging`. In a group's ⋯ menu, Edit group,
  Import, Hide and Export are now one row shape with every label starting at the same edge;
  Edit group and Import gained icons like Hide and Export.

- **11C Chat confirmation lifecycle** (no migration): on `prestaging`. After a Chat question is
  answered (Fill in a missing role, Yes, save on an unusual weigh-in, Confirm an estimate, Which
  journal?), the question card turns into the receipt in place: no stale "Missing Role" beside it.
  The button reads "Saving…" while it saves; a double tap or a retry can't save twice (the server
  replays the first result by proposal id, kept on the proposal; journal picks keep their message
  id). Lost connection: the card stays open with "Try again: it won't save twice." A refused fill
  value stays open with the reason. An open question scrolled off screen shows a "Question
  waiting" pill above the composer. Estimates and unusual weigh-ins still need the tap. Not yet
  checked in a live browser (static renders only).

- **11B Compact Chat receipts** (no migration): on `prestaging`. A save in Chat or Quick log
  now reads as a record: a check, "Weight saved" (in the same pink as View entry and Undo) / "Application saved" / "Food saved" with the day in the top-right corner, the value,
  the day, Undo, and View entry (only where that record can be opened). No avatar, TALOS name or
  "Saved:" on code-built cards; TALOS shows only on a model's reading (estimates, "Where does this
  go?", the EOD split). Confirmed estimates carry an Estimate tag and "~" values. Answered
  questions collapse to their title instead of repeating "Saved"/"Confirmed". A part that wasn't
  written is now an error line, never a check. Receipts follow Undo and the toast's Redo. The
  evening EOD button no longer sits over the first message. Not yet checked in a browser. Contract
  for 11C: `docs/chat/receipt-contract.md`. Next: 11C (confirmation lifecycle) builds on it.

- **11A Journal routing & privacy** (no migration): on `prestaging`. A bare `journal: …` in Chat
  no longer saves to the Work Journal: it shows "Which journal should this go in?" (Uncategorized,
  Personal, custom journals, and Work for the owner only) with Save and Cancel; nothing is written
  before Save, and Cancel puts the words back in the message box. `personal:`, `diary:`, a custom
  journal's name and (owner) `work journal:` still save straight away. Decided by code, no model,
  AI off included. Saved journal entries read "Saved to Personal journal, Dec 27" and Chat history
  keeps "Journal entry", never the words, for every account. The Chat model can no longer file
  anything to a journal and never sees custom journal names. Not yet checked in a browser as the
  owner. Receipt contract for 11B/11C: `lib/agent/JournalReceipt.ts`.

- **Hevy import, alongside Liftoff** (no migration): on `prestaging`. Lifts' Import sheet is now
  Import workouts and takes Hevy's `workouts.csv` as well as Liftoff's, naming which app it read;
  a Hevy CSV pasted into Chat imports the same way (code, never the model). kg converts to lb and
  km to miles, and the preview says so. Warm-up sets are saved with a "Warm-up" note and left out
  of each session's best e1RM. Hevy's format comes from a community sample, not a real export:
  try one from your own Hevy account. Not yet tried in a browser.

- **Recurring reminders, the owner's only** (**migrations** `20261227160000_recurring_reminders.sql`:
  new tables, an hourly pg_cron job, an owner-only restrictive policy, `open_reminders` gains a
  `repeats` column; and `20261227160100_friday_reminder_recurring.sql`, on its own: the Friday
  work-journal cron job becomes a rule, and `add_scheduled_reminder` is dropped). On `prestaging`.
  Tabs > Recurring Reminders: add a reminder that repeats every day, on chosen weekdays, monthly
  on a day (past the month's end means its last day) or yearly; each shows its next day. On each
  day it falls on, an ordinary reminder tagged Repeats lands on the Reminders banner, one at a time
  (no new copy while the last is open). Undo works on rules. Needs staging after a promote: the
  migrations mean it can't run on 3100. Follow-up: creating them from Chat or the connector.

- **People: activity counts, and the privacy page says what the owner sees** (**migration**
  `20261227120000_owner_user_activity.sql`, a new owner-only function, nothing else). Each person's
  page in People gets an Activity section (live entries and the latest date per tracker, counts
  only, never text; private journals count too), and their row says "Logs in N trackers". The
  privacy page gains "What the owner sees about how you use TALOS". On any local port (prod's
  database) the section says "Activity isn't available yet"; real counts on staging after a promote.

- **10A, Weight's view hierarchy** (no migration): on `prestaging`. Weight's summary reads
  Latest weigh-in, This week avg and Last week avg, each average with its days and dates. Under
  the chart, a History heading with Timeline / Averages / Entries (was Log / Weekly / Daily), a
  line saying what each lists, and Sort · Newest first / Oldest first for all three (Log said
  "Oldest first" while showing newest first, on prod too). Week cards lead with their dates; the
  chart names the selected week by its dates and says how to explore it; the legend shows Phase
  and Break; "Phases" is Edit phases. The handoff for 10B–10E (audit, gaps vs hypotheses, file
  ownership, the week/view/order contract) is `docs/weight/10a-handoff.md`. Not yet tried on a
  real phone or in the light theme.
- **10B, Weight's chart and History navigation** (no migration): on `prestaging`. On the chart,
  hover only previews; a click, tap or arrow key selects a week, and its dates, average, "N of 7
  days", phases and breaks show under the chart with Show in history and ×. Tapping a phase or a
  break (or its button there) shows what was recorded: name, dates, targets, Edit phase. A range
  control (3 months · 6 months · 1 year · All, default All) appears once history is long enough;
  averages stay whole-week. A month or more with no weigh-ins breaks the line. History gets Go to
  (a date), a Latest pill once the newest week is scrolled away, and Averages rows that open their
  week in Timeline; an empty week goes to the nearest one with weigh-ins and says so. Open:
  the chart dashes the newest point whenever that week has under 7 days, even once it's over
  ("partial" still means two things). Not yet tried on a real phone or with a screen reader.
- **10C, Weight's Timeline** (no migration): on `prestaging`. Each Timeline week card starts
  with its dates (the year when it isn't this year), "Avg 182.4 lb" and "N of 7 days" ("so far"
  on the current week), the same numbers as Averages. Weigh-ins, notes, phase starts and breaks
  each look different; a note written on a day with a weigh-in sits under that weigh-in, a note
  on a day without one is its own dated row, and a note whose text repeats the weigh-in's note
  shows once. Notes past 4 lines get Show more. The newest 4 weeks with weigh-ins are open, older
  ones show just their header with "3 weigh-ins · 1 note · Show week"; Go to, Averages rows,
  Latest and the chart's Show in history open the week they land on. Month headings between
  weeks. Averages still says "partial" for any week under 7 days. Not yet tried on a real phone,
  on the owner's real notes (staging's owner has none), or with a screen reader.
- **Pink Home card titles and icons** (no migration): on `prestaging`. In dark mode the titles
  and icons on Home's cards are pink; other text stays white.
- **Home's section headers are bold white** (no migration): on `prestaging`. Reminders, To apply,
  Once in a while and Hidden trackers at Weight's heading size, no pink bar; card titles unchanged.
  Once in a while's and Hidden trackers' descriptions now sit in an ⓘ beside the title that opens a
  box on hover or tap (the ⓘ no longer turns sideways when the section opens); while editing, Hidden trackers still says "Use ⋯ to bring one back."
- **10D, adding and editing on Weight** (no migration): on `prestaging`. The floating + opens
  a menu of Weigh-in, Note, Phase and Break, names only; its ⓘ shows a line on what each is (a
  phase's calorie and protein targets are Nutrition's for those dates; a break changes no average). A
  weigh-in is now two taps, the owner's call. Also the owner's call, to cut text: the chart's
  how-to line and the one-line explanation under Timeline / Averages / Entries are gone, and Go
  to jumps only when Go (or Enter) is pressed, not as soon as a date is picked. Weekly average and History are now bold white headings with a
  pink bar, and History starts below a dividing line; the summary's three titles
  match, a size smaller. There's no Add button by History. The scattered Add note and Add break
  buttons are gone; Edit phases stays. Until there's a phase or a break, a short "No phases yet /
  No breaks yet" line under the legend says what they are. The note box is 8 lines tall and keeps
  text exactly as typed; standalone notes get a chart dot too. The chart's break detail gains
  Edit break. Entries rows show a chevron and say tap to edit or delete (swipe still works);
  Timeline records highlight under a mouse. A note's date still can't be changed (no API for it).
  Audit in `docs/weight/10d-audit.md`. Not yet walked inside a group, on a real phone, or with a
  screen reader.
- **10E, Weight across screen sizes and inputs** (no migration): on `prestaging`. On a screen
  1024px or wider, Weight's column is 760px (the chart and History get more room), and in a
  group the strip above widens only while Weight shows; phones and tablets keep the 560px column.
  At large text nothing scrolls sideways: History's rows wrap, chart labels grow with the text,
  and a Timeline row puts its date above the weight when both don't fit. Keyboard focus is always
  visible and never lands under the tab bar or the +. Small controls get 44px tap areas with no
  visual change; the legend is 12px. Audit: `docs/weight/10e-audit.md`. With 10D now merged too,
  History's heading at large text and the + / Add menu's focus order still need a look. The shared problems it found are now fixed
  app-wide (below).
  Not yet tried on a real phone, in the light theme or with a screen reader.
- **Shared accessibility fixes from 10E** (no migration): on `prestaging`. On every screen, at
  large text a title wraps only between words (actions move below; a single word too wide for the
  row shrinks), group names too. Every swipe row shows its full keyboard focus ring; swipe to
  delete is unchanged. The small lines under summary numbers are 12px (were 11px). 10D + 10E
  checked together on Weight: History's row wraps cleanly at 200% text, the + menu works by keyboard
  and returns focus, and both fit the wide desktop column. Follow-up, also on `prestaging`: at 375px
  with 200% text (iOS or browser zoom; the app's own Text size tops out at 125%, where none of this
  showed) nothing scrolls sideways on 44 screens checked. Nutrition's week picker fits, Finances'
  switch puts Subscriptions on its own row, summary numbers shrink to fit their box, the tab bar's
  labels stay whole and the bar stops at 76px, Home card titles and contact and document titles wrap
  between words, and long file names wrap after underscores. At 100% the screens are pixel-identical
  except file names, which now wrap after an underscore instead of mid-word. Left: an email address
  in Settings > Account still breaks mid-address at 200%; Lifts' chart header wraps "Estimated 1RM".
- **10A–10E and the shared accessibility fixes are on prod**: `main` and `staging` reached
  `c041f2f8` on 2026-12-27, so "on `prestaging`" in the five entries above is out of date. (?)
  Which session shipped it, and whether the other entries here that predate it went with it.
- **10F, Weight's regression and usability check** (no migration, no app change): on
  `prestaging`. Prod before Phase 10 compared with Phase 10, both on staging's database with two
  synthetic accounts (`9i-weight-empty`, `9i-weight-history`: 707 weigh-ins over two years, made
  by `demo-seed --staging --persona weight-empty|weight-history`). No regressions: every
  weigh-in, note (byte for byte), phase, break, weekly average and the export are identical.
  Add, edit, delete and Undo, Import, Chat, no-AI and account isolation all work. A
  test over the same fixture now guards history. Friction seen in the walkthrough, not changed:
  an empty account's big button is Import, not a first weigh-in, and its help says "Add" for an
  unlabelled +; tapping the chart's phase name opens the editor; Averages and Entries show no
  year; at 200% text on a phone the page still drifts ~50px sideways (summary title,
  year-crossing week ranges; the large-text follow-up above, merged after 10F, fixed the summary titles, (?) the week ranges). Write-up with suggestions: `docs/weight/10f-validation.md`. Not
  verified: a real phone, the PWA, iOS date picker, screen readers, chart drag, swipe to delete,
  live MCP `log_weight`.
- **Journal entries open ready to edit** (no migration): on `prestaging`, tapping an entry
  goes straight to its editor; there's no read-only view and no Edit button first. An entry with
  formatting on gets a Preview button, and tapping the preview goes back to editing.
- **Last cycle's recruiting** (no migration): on `prestaging`, Callbacks and Applications show
  this cycle (July to June) and fold each earlier cycle below; the Callbacks and Recruiting
  summaries offer This cycle and earlier cycles; Active opportunities and Offers now count this
  cycle only. The 2025–26 import ran on prod 2026-12-25 with the owner's OK: 477 applications and
  32 callbacks (30 linked), each undoable; a re-run adds nothing. Until this code is promoted and
  shipped, prod's current screens list those rows alongside this cycle's.
- **Connector Season privacy fix, to ship on its own** (no migration): asking Claude for a
  season gives its name, dates and figures, never its plan or updates. On `prestaging`, and on
  branch `connector-no-season-text`, which sits directly on prod's `main`, so it can go to prod
  ahead of the staging batch once you say so.
- **On `prestaging`, waiting for you to promote it** (no migrations): text across the app is white in dark mode and near-black in light (no grey or silver; screen titles lose their grey fade; placeholders lighter than typed text; disabled buttons, past calendar events and answered Chat cards stay slightly dimmed); on Home, the small lines under each card's big number sit in their own soft pill, alternating pink and lavender, always one line (the text shrinks a little on narrow cards, then a long label ends in …; the number stays whole), and the big number with its unit ("185.0 lb latest") is one line too (dashed on onboarding's example cards); in Home's edit mode every card (custom journals, Contacts, Resume, Portfolio and Recurring included) renames its title, lines and each status or stage pill (no unit: removed, the owner found it confusing), and Edit group, from Home's edit mode or the group's own screen, its lines and pills (display only; Undo doesn't cover Home-card or group changes, as before, kept beside the picks in home_cards, no migration); shorter built-in units ("5 interviews, all time", "Applied, all time"; 10+ interviews still cut on a 360px phone); Preparation holds LeetCode, System Design, AI-Assisted and Behavioral as sections, with one Preparation card on Home replacing their cards; restoring Preparation from Hidden trackers brings back the tools hidden with it; a fast scroll no longer
  flashes the red Delete square behind journal entries and other swipe rows; 9I-05's privacy
  checks (tests only); 9I's inventory, snapshot tool and persona seed (scripts and docs only); 9I-04's fixes (the Recruiting overview's summary is a closed fold, failed loads on Callbacks, an event's page and the bullet bank say what failed with Retry, bigger back arrow and debrief box, List / Pipeline pill spacing); a failed recruiting read fails only Home's recruiting cards, with Retry; group numbers say "1 interview held"; Spending, Subscriptions, Seasons, reminders, Experiences and notepads say what failed, with Retry; tapping a logged food shows a servings stepper
  right in that sheet, with the new calories and protein as you change it and a Save (Bruce's
  report); Add food's USDA section holds five placeholder rows while it searches, so the sheet
  doesn't change size; Home shows one Journals card (every entry, opening Journals) where it showed
  Personal and Journals both, kept where Personal sat in saved orders and groups, and its switch in Settings > Trackers is now called
  Journals (Chat's chip and the export stay Personal Journal); a group with more than four trackers switches with one button naming the current tracker, styled like the pills (40px with 15px type, like the Recruiting overview's buttons, which shrank to match) and opening a sheet of them all, in place of the sideways-scrolling pills (groups of 2–4 keep the pills). Weight has an Import button (and an Import from notes card when empty): paste a weight note from a notes app and every line that starts with a date and a weight becomes a weigh-in, with words after the weight as that day's note; it shows the date range, which lines were left out and why, a year stepper for dates written without a year, and days that already have a different weight (replaced only if you tick it). One Undo takes the whole import back. On a phone, Health setup's Calorie goal and Protein goal boxes sit on one line (the longer label used to push its box down; Settings > Targets too).
- **One-tap invites** (no migration): on `prestaging`. In Settings > Invites, Invite gives a Share
  link button (share sheet, or copy on a computer). Each link carries its own code, so the friend
  can sign up with any email without typing it. The install screen shows the code, because an
  iPhone Home Screen app starts without it. A beta candidate's page has Invite: it invites,
  links the account email and marks them Invited in one go. Not yet tried on a real phone.
  Open: Continue with Google with a different email than the one invited is still refused. The
  fix is either a hint on signup or a change to the auth hook (owner's call).
- **One People page** (no migration): on `prestaging`. Settings > Talos > People replaces Users,
  Beta candidates and Invites, and their old addresses redirect to it. It has one row per person,
  matched by email, with a stage (Candidate, Invited, Signed up, Passed, Disabled) worked out
  from the data and never written. The person's page holds that person's notes, timeline, invite
  (code, Share link, Remove) and account controls (AI, caps, Revoke tokens, Disable). The + adds,
  invites and shares in one sheet. Not yet tried in a browser.
- **Older unmerged branches**: `6d-journal-capture`, `recruiting-adaptive` (superseded by 9H's Career setup layout),
  `weight-export-no-lifts`, `lifts-export-button`, `group-export`, `protein-factor` (suggests
  0.8 g protein per lb; the app says 0.7), `consistent-tracker-menus`, `watch-card-refresh`,
  `home-stat-labels`. Each has 1–2 commits not in `prestaging`. (?) Some may be superseded by
  later merges; keep, merge or drop?
