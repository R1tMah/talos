# Where TALOS is rigid: audit, 2026-12-08

> **Status, 2026-12-09.** Fixed and merged: spending categories; #1 (sections say Failed),
> #6 (application statuses), #17 (spending window), #21 (EOD start hour), #24
> (Recommendations categories). Everything else below is still open.

This lists what the owner would want to change but can't without a code change or a migration.
I checked every finding against the code on branch `rigidity-audit` (main at 63a174d), and
confirmed that no setting or screen for it exists. Spending categories are left out because
another builder is fixing them.

Effort: **S** is UI-only or a settings column, under a day. **M** needs a new table or column
plus UI, with chat and connector tools touched. **L** cuts across many files or another repo.

## Top 10 (value ÷ effort)

| # | Finding | Effort |
|---|---------|--------|
| 1 | Sections vanish when their read fails (Reminders, To apply, Saved spendings, inbox banner, Weekly email settings) | S |
| 2 | You can't add an application status ("Ghosted", "Withdrawn") from the form | S |
| 3 | Recurring reminders: you can't make one. The Friday work-journal reminder is a cron line set in UTC | M |
| 4 | Recommendations categories are a fixed list of 10 (reuse the spending-categories fix) | S–M |
| 5 | The EOD button only appears from 10 PM | S |
| 6 | The Lifts Push/Pull/Legs split and "Big three" are hard-coded exercise names | M |
| 7 | You can't hide or reorder TALOS home cards (Chess is always shown) | M |
| 8 | Chat has no place for your own standing instructions | S–M |
| 9 | Spending tracking starts on a hard-coded date, and the rolling window is fixed at 30 days | S |
| 10 | Feature flags (Finances, Workout, Vanguard) need an env change and a redeploy | S–M |

---

## Across the app

### 1. Sections that disappear instead of saying "Failed" ★
**What:** When a read fails, several sections render nothing, so it looks as if you have no reminders or nothing to apply to.
- General reminders on TALOS: `components/Reminders.tsx:28` (`if (!rows) return null`; `useGeneralReminders` sets `failed`, but it's never read).
- "To apply" banner and list: `components/ApplyReminders.tsx:31`. The same happens on the Applications tab.
- Saved spendings on Spending: `components/SavedSpends.tsx:184`. It's still silent here, the example from the brief. The chips on Chat are silent too: `components/SavedSpends.tsx:237`.
- Inbox-update banner: `components/InboxBanner.tsx:17-30` ignores `error` entirely.
- Settings > Weekly email: `components/WeeklyEmailSettings.tsx:33-40,86`. A failed read leaves the page blank under its header.
- The Weekly digest row in Settings (`app/settings/page.tsx:62`), and the Long Term and Future Letters cards on TALOS (`app/tabs/page.tsx:32,41`), drop the error and show "–" or nothing.
- Archived tabs: `lib/archivedTabs.ts:14`. If the read fails, archived tabs reappear and "Shown and archived" in Settings goes blank.

**Why it matters:** These are the sections you look at every day. A blank reads as "nothing to do", which is the worst way for this to fail.
**Fix sketch:** UI only. Each hook already has `failed` (or `error`) available, so show the standard "Failed. Retry" line. **S** (about an hour per site).

### 2. The logical day starts at 4 AM, fixed
**What:** Anything before 4 AM counts as the previous day, everywhere.
**Where:** `lib/date.ts:22,34`, `lib/eod.ts:124`, the weekly-email hours (`lib/email/weekly.ts:42`, check `send_hour between 4 and 23` in `supabase/migrations/20261106210000_weekly_email_options.sql:29`), and the SQL `- interval '4 hours'` (for example `supabase/migrations/20261025060000_friday_journal_reminder.sql:20`).
**Why it matters:** It only bites on very late nights. It's worth knowing about, but it isn't worth doing yet.
**Fix sketch:** A `day_starts_at` setting read in both TypeScript and SQL. **L**, because the client, the server and SQL functions all hard-code 4.

### 3. Feature flags are build-time env vars
**What:** Finances, Workout and Vanguard are switched on or off only through `NEXT_PUBLIC_FLAG_*` plus a redeploy.
**Where:** `lib/flags.ts:7-14`. They're used in `components/TabBar.tsx:20`, `app/finances/layout.tsx:7`, `app/settings/page.tsx:172` and `components/PlaidConnections.tsx:17`.
**Why it matters:** You can't hide Finances or try Vanguard from your phone.
**Fix sketch:** Move them to `settings` columns, or make Finances, Workout and Vanguard archivable (see 4). **S–M**.

### 4. Which tabs can be archived is fixed
**What:** Chess, Finances, Portfolio, Future Letters, Long-Term Reminders, Resume, Weight and Nutrition can't be hidden.
**Where:** `lib/tabs.ts:5-20` (ARCHIVABLE) and the DB check `archived_tabs <@ array[...]` (latest at `supabase/migrations/20261107140000_life_experiences.sql:181`). The Chess card is always rendered: `app/tabs/page.tsx:170`.
**Why it matters:** The Chess card takes up home-screen space on days you don't play.
**Fix sketch:** Add keys to ARCHIVABLE and replace the check constraint. **S** per tab, plus a migration.

### 5. Home-card order and the bottom tab bar are fixed
**What:** Settings > Home cards turns rows on and off, but you can't reorder cards or hide a card. The bottom bar's order is fixed too.
**Where:** The card order is the JSX order in `app/tabs/page.tsx:93-260`, and the registry is `lib/homeCards.ts:20-58`. The bar is `components/TabBar.tsx:12-20`.
**Why it matters:** You see it every time you open the app. Reordering puts what you check most at the top.
**Fix sketch:** Add `order text[]` and `hidden text[]` to `home_cards`, render cards from the registry in that order, and add drag or up/down controls in Settings > Home cards. **M**. The tab bar is lower value: **S** once the card pattern exists.

---

## Recruiting

### 6. Application statuses ★
**What:** The status picker offers only Applied, OA Stage, Interview, Offer, Rejected, plus statuses already in use. You can't type a new one ("Ghosted", "Withdrawn", "Final round") from the form. Chat can, because `statusOf` keeps unknown words. The TALOS card shows at most 4 statuses.
**Where:** `lib/applicationsData.ts:23`, the same list copied in `lib/agent/tools.ts:1583`, the select in `app/tabs/recruiting/ApplicationsScreen.tsx:63,101`, the cap in `app/tabs/page.tsx:54`, and the connector's ask list in `lib/connector/recruiting.ts:200`. The column has no DB check.
**Why it matters:** This is weekly during recruiting, and ghosted applications are the most common outcome.
**Fix sketch:** Add an "Other…" option that becomes a text field, for **S**. Or add an `application_statuses` table with order, so you can rename or retire statuses and chat and the connector read it, for **M**.

### 7. Callback types
**What:** Callback types are fixed to OA, Interview and Recruiter. There's no "Onsite", "Hiring manager" or "Take-home".
**Where:** `lib/callbacksData.ts:11`, `app/tabs/callbacks/fields.ts:6`, the chat enum in `lib/agent/tools.ts:1936,1948` (anything else silently becomes "Interview"), and the connector in `lib/connector/recruiting.ts:23,270,289` and `lib/connector/interview.ts:221`. The TALOS card counts only Interview, OA and Recruiter (`app/tabs/page.tsx:142`). The DB has no check.
**Why it matters:** Monthly or less often. "Interview" covers most of these.
**Fix sketch:** A `callback_kinds` table plus card rows built from it. **M**. Chat silently turning an unknown kind into Interview is worth fixing even alone (**S**).

### 8. The default position for chat applications is "SWE"
**Where:** `lib/agent/tools.ts:1586`, also used by the connector (`lib/connector/recruiting.ts:86`).
**Why it matters:** It bites when you apply to ML or PM roles through chat.
**Fix sketch:** A settings column. **S**.

### 9. Inbox-update rules
**What:** Inbox updates only recognize confirmation, OA, interview and rejection emails. Each kind maps to a fixed status, and offers are treated as irrelevant. The Gmail search terms are fixed too.
**Where:** `lib/inbox.ts:4-14,20-24`, the model enum in `lib/agent/inbox.ts:30-38`, and the checks at `supabase/migrations/20261107160000_inbox_updates.sql:31,44,51`.
**Why it matters:** An offer email never gets proposed. That's rare, but it's the email that matters most.
**Fix sketch:** Add "offer", which is code plus a check-constraint migration, **S**. Editable search terms in Settings > Inbox would be **S** more.

### 10. Resume bank tags are only SWE and AI/ML
**Where:** `lib/resumeBank.ts:6-9` and the checks `tags <@ array['swe','aiml']` at `supabase/migrations/20261126120000_resume_bank.sql:60,75,91`. The import script also only takes `--swe` and `--aiml` (`lib/resumeImport.ts:89-110`).
**Why it matters:** It bites as soon as you target a third kind of role (data, PM, quant).
**Fix sketch:** A `resume_tags` table, and drop the checks. **M**.

### 11. Behavioral mock areas
**What:** Every mock asks exactly one question in each of six fixed areas, plus an optional "Motivation & Fit". The Yap Penalty is fixed at 1 point per 15 s, capped at 3.
**Where:** `lib/mock/score.ts:5-17,56-57` and the checks at `supabase/migrations/20261107100000_behavioral_mocks.sql:32-34,51`.
**Why it matters:** You'd want to drill one weak area, or match a company's own principles.
**Fix sketch:** Pick areas per mock (**S** if the list stays fixed). An owner-defined area list (**M**) means dropping the `area` and `position` checks.

### 12. LeetCode results and hints are fixed lists
**Where:** `app/tabs/interviews/LeetCodeScreen.tsx:16-20`, `lib/connector/leetcode.ts:22-24`, and the check at `supabase/migrations/20261017051322_leetcode_fixes.sql:7`. The problem catalog (`lc_catalog`) has no screen, so you can't fix a wrong topic or add an alias.
**Why it matters:** The lists fit LeetCode well. The catalog matters more: an alias chat doesn't know makes it ask every time.
**Fix sketch:** Editing the catalog's aliases and topic from the attempt sheet is **S–M**. Leave the lists alone.

---

## Fitness

### 13. The Lifts split and "Big three" ★
**What:** Lifts groups exercises into Push, Pull and Legs from a hard-coded list of your exercise names. Anything new lands in "Other" until the code changes. The three headline lifts are hard-coded too.
**Where:** `lib/liftoff.ts:286-314`, used in `components/LiftsScreen.tsx:25-40`.
**Why it matters:** It bites every time your program changes, and Lifts is always on.
**Fix sketch:** A `lift_splits` table (split name, exercise names) and a `headline_lifts` setting, edited from the Lifts screen ("Move to Pull", "Pin to top"). **M**.

### 14. Workout plans are read-only (behind FLAGS.workout)
**Where:** In `app/settings/page.tsx:315-328`, the Plans sheet only lists plans. Exercise variants are hard-coded in `lib/workoutData.ts:77`.
**Why it matters:** None while the flag is off. Fix it before turning Workout on.
**Fix sketch:** **M**.

### 15. Runs and weight units
**What:** Weight is lb only, and runs are mi only (km is converted on input).
**Where:** Throughout the code, for example `app/tabs/runs/page.tsx:16` and `lib/connector/weight.ts:18`.
**Why it matters:** Low for this owner.
**Fix sketch:** **M**. Not recommended.

---

## Nutrition

### 16. No carb or fat targets
**What:** Targets are calories and protein only. Carbs and fat are logged and totalled (`lib/stats.ts:44`) but have no target.
**Where:** `app/settings/page.tsx:167-170,244-262` and the `daily_targets` columns (`supabase/migrations/20261125100000_daily_targets.sql:12-17`).
**Why it matters:** It only matters if you ever track macros. Today the app is protein-first.
**Fix sketch:** Nullable target columns, plus `targets_for` and the phases. **M**.

---

## Finances and Spending

### 17. The spending start date and rolling window ★
**What:** Spending ignores everything before 2026-10-25, and "Last 30 days" is fixed.
**Where:** `lib/spending.ts:38` (SPENDING_SINCE) and `lib/spending.ts:69` (ROLLING_DAYS), used in `components/Spending.tsx:80,102,139`.
**Why it matters:** An older entry you back-fill never counts, without any message, and a 7-day view is a natural thing to want.
**Fix sketch:** Two settings columns, or derive the start date from the first entry. **S**.

### 18. Subscription billing periods
**What:** Subscriptions bill only weekly, monthly or yearly. There's no quarterly or every-6-months option.
**Where:** `lib/subscriptions.ts:4-5,17-18` and the check at `supabase/migrations/20261024030000_subscriptions.sql:14`.
**Why it matters:** It's rare, but some gyms and insurance bill quarterly.
**Fix sketch:** Store `every_months` (or keep the enum and add `quarterly`). **S** for the enum.

### 19. No spending budgets
**What:** There's nowhere to set a monthly budget overall or per category.
**Why it matters:** It's the most common next step after tracking. It was confirmed absent: `rg -i budget` finds nothing relevant.
**Fix sketch:** Build it after the categories table lands. **M**.

---

## Long Term, Reminders, End of day

### 20. Recurring reminders ★
**What:** You can't create a repeating reminder. The one that exists, "Update your work journal" on Fridays, is a `cron.schedule` line in a migration. It's pinned to 12:00 UTC, so it drifts an hour with daylight time and ignores your timezone setting.
**Where:** `supabase/migrations/20261025060000_friday_journal_reminder.sql:36`. No repeat field exists in `components/Reminders.tsx` or `lib/generalReminders.ts`.
**Why it matters:** It comes up weekly (laundry, rent, journal), and today the only workaround is a migration.
**Fix sketch:** A `recurring_reminders` table (body, weekdays or every N days, hour), one `cron` tick that calls `add_scheduled_reminder`, and a Repeat field on the reminder sheet. Then retire the Friday job. **M**.

### 21. The EOD button's start time ★
**What:** The EOD button shows from 10 PM until 4 AM, fixed.
**Where:** `lib/eod.ts:123-124`, used at `app/page.tsx:120`.
**Why it matters:** You see it nightly, and you might wind down at 9 or log at 7 PM.
**Fix sketch:** Add `settings.eod_from_hour`, with a row in Settings > End of day. **S**. The questions themselves are already editable.

### 22. EOD destinations are fixed
**What:** An EOD question can only point at the built-in tabs, or "its own log".
**Where:** `lib/eod.ts:4-24` and the `eod_questions.target` check at `supabase/migrations/20261113100000_eod_all_tabs.sql:9`.
**Why it matters:** Low. "Its own log" already covers new topics.
**Fix sketch:** None needed until journals become owner-defined (see 23).

### 23. Journals are a fixed set of three
**What:** The journals are Personal, Work and Content. You can't add a fourth (Gratitude, Reading notes) or rename one.
**Where:** `lib/tabGroups.ts:16-21`, `lib/tabs.ts:12-14`, and `notes_kind_check` at `supabase/migrations/20261025210000_aiassisted_notes.sql:8`. They're also in chat's tabs and aliases (`lib/tabs.ts:30-60`) and the EOD targets.
**Why it matters:** Occasional, but once you want a new journal, nothing short of a migration will do.
**Fix sketch:** A `journals` table, with `notes.kind` becoming a journal id for owner journals, plus chat chips built from it. **L**.

---

## Recommendations, Learning, Chess, Portfolio

### 24. Recommendations categories ★
**What:** Recommendations have 10 fixed categories. There's no Games, Apps or Courses.
**Where:** `lib/experiences.ts:5-8`, the check at `supabase/migrations/20261107140000_life_experiences.sql:14-16`, the chat enum at `lib/agent/tools.ts:2744,2768,2814`, and the form at `app/tabs/experiences/page.tsx:21`.
**Why it matters:** It bites whenever someone recommends something off-list. It's the same shape as spending categories.
**Fix sketch:** Copy whatever pattern the spending-categories builder lands (table, Settings screen, chat enum built from rows). **S–M** once that exists.

### 25. Learning sessions and models
**What:** Lessons are written for "20–30 minute" sessions with 3–4 bullets. The Architect is Sonnet and the Tutor is Haiku, with no picker. Behavioral mocks do have one.
**Where:** `lib/learning/architect.ts:8,46-48,62`, `lib/learning/tutor.ts:8`, and the bullets check at `supabase/migrations/20261107010000_learning.sql:32`.
**Why it matters:** It matters if you want short 10-minute lessons, or Opus for a hard topic.
**Fix sketch:** Lesson length on the new-curriculum form, plus a model picker reusing `MockModelSettings`. **S–M**.

### 26. Chess account
**What:** The chess.com username is hard-coded.
**Where:** `lib/chess.ts:6`, used by `app/api/chess/route.ts:86`.
**Why it matters:** It only bites if you switch accounts.
**Fix sketch:** A settings column. **S**.

### 27. Portfolio project tags
**What:** Portfolio project tags are fixed to Full-Stack, ML, Data Science, CV and NLP.
**Where:** `lib/portfolio/types.ts:7`, validated at `app/tabs/portfolio/page.tsx:98`.
**Why it matters:** The portfolio site's JSON Schema enforces the same list.
**Fix sketch:** It needs the other repo changed as well. **L**, so skip for now.

---

## Chat and connector

### 28. No standing instructions for chat ★
**What:** Chat's rules (`lib/agent/run.ts:156-172`) are fixed. You can't add your own ("coffee is always Food & drink", "'gym' means log a workout", "assume Chipotle bowl = my usual").
**Why it matters:** Every misfile today means a code change or a correction each time. Auto-save confidence (Settings) is the only lever.
**Fix sketch:** Add `settings.chat_instructions` text, appended to the system prompt, and edit it in Settings > Chat. The connector's skill (`connector/SKILL.md`) could read it too. **S–M**. The risk is prompt bloat, so cap the length.

### 29. Chat tab words and chips
**What:** The words that send a reply to a tab ("lc", "diary") and the order of chips are fixed.
**Where:** `lib/tabs.ts:30-60`.
**Why it matters:** Low. `lib/agent/learned.ts` already learns from your corrections.
**Fix sketch:** **S** if wanted. Low priority.

### 30. Chat model
**What:** Chat, inbox, EOD parsing and the Tutor are fixed to Haiku.
**Where:** `lib/agent/run.ts:18`.
**Why it matters:** Mostly about cost and quality. Settings > API usage shows the cost, but there's no switch.
**Fix sketch:** Reuse the mock model picker. **S**.

### 31. Connector thresholds
**What:** The connector asks before saving spending over $1,000, and the interview sheet looks back 7 days.
**Where:** `lib/connector/spending.ts:39` and `lib/connector/interview.ts:26`.
**Why it matters:** These are reasonable internals.
**Fix sketch:** Listed only for completeness. Don't change them.

---

## Already editable (checked, not rigid)

These already have a setting or screen: calorie and protein targets (with per-day history), phases, rest time, auto-save confidence, timezone, archived tabs (for the archivable ones), home-card rows, EOD questions (wording, order, target, on and off), weekly email (day, hour, items, hide-empty), inbox scanning, mock models, About Talos text, seasons (with dates), Watch sources (kinds, refresh, config), saved meals, saved spendings, reminders, and long-term reminders.
