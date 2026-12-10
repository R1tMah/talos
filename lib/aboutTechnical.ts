// Settings > About, Technical view: how TALOS works, precisely, with its limits. Each section
// is one editable piece ("tech:<section>" in public.about_edits). Every claim here was checked
// against the code when written; tests/unit/about.test.ts fails when a connector or chat tool,
// cron job, undoable table, flag, model or env var exists that this text doesn't name.

export interface TechSection {
  key: `tech:${string}`;
  title: string;
  text: string;
}

const lines = (...ls: string[]) => ls.join("\n");

export const ABOUT_TECHNICAL: TechSection[] = [
  {
    key: "tech:architecture",
    title: "Architecture",
    text: lines(
      "A Next.js 16 app (App Router, React 19, TypeScript), mobile-first and installable (app/manifest.ts). It is deployed on Vercel: there is no vercel.json, so the project's defaults apply, and env vars are set there. The data lives in one Supabase project: Postgres, Auth, Storage (private buckets resumes, job-attachments, letter-pictures), Vault, pg_cron and pg_net.",
      "",
      "- Sign-in: Supabase Auth. proxy.ts (Next 16's middleware) refreshes the session on every non-static request. Signed out, pages redirect to /login and /api/* gets 401, except /privacy, /terms and the machine endpoints that check their own secret: /api/watch/refresh, /api/email/weekly, /api/push/tick, /api/letters/deliver, /api/inbox/scan, /api/plaid/sync, /api/plaid/webhook, /api/mcp, /api/extension/*, the connector's OAuth endpoints (/api/oauth/*, where authorize checks the session itself) and the OAuth metadata under /.well-known/oauth-*. The proxy only checks that someone is signed in; whether it's the owner is decided by RLS and, in API routes, by ownerDb() (lib/agent/server.ts), which calls is_owner().",
      "- Most screens are client components that query Supabase directly with the owner's session (utils/supabase/client.ts), so RLS is the real boundary. Server routes use either the owner's session or, for jobs, the connector and the extension, the service key (SUPABASE_SECRET_KEY, utils/supabase/admin.ts), which bypasses RLS.",
      "- Models: the Anthropic SDK, which reads ANTHROPIC_API_KEY. Every call's token usage is logged to api_usage (Settings > API usage, priced in lib/apiUsage.ts).",
      "- Chrome extension (extension/): Manifest V3. It posts a job posting to /api/extension/capture with a bearer token made in Settings > Extension (only its SHA-256 is stored, revocable); CORS is pinned to the extension's id (TALOS_EXTENSION_ID).",
      "- Feature flags (lib/flags.ts): NEXT_PUBLIC_FLAG_WORKOUT (off by default), NEXT_PUBLIC_FLAG_FINANCES (on), NEXT_PUBLIC_FLAG_VANGUARD (off), NEXT_PUBLIC_ONBOARDING (off; the beta onboarding flow). They are inlined at build time, so changing one needs a redeploy.",
      "- A leftover localStorage store (lib/store.tsx, key talos.v1) still wraps the app in app/layout.tsx; no screen reads it. All data is in Supabase.",
    ),
  },
  {
    key: "tech:data",
    title: "Data model and integrity",
    text: lines(
      "- Per user: every table but lc_catalog has a user_id, and its RLS policies let a signed-in person see and write only rows where user_id = (select auth.uid()); anon gets nothing. A new row's user_id defaults to default_user_id(): the signed-in user, or the owner for service-key writes, which carry no login, until those map to a user. Uniqueness (one weight a day, one category per name) and the one-row tables (settings and the like, each row id 1) are per user too. lc_catalog, the LeetCode problem list, is shared: everyone signed in reads it, only the owner writes it. is_owner() (one fixed auth user id) still guards custom tools, Plaid, Google and storage. Secrets are kept from the owner's own session too: plaid_items and google_auth have no grants for it at all, and extension_tokens' token_hash column isn't granted; they're read only with the service key.",
      "- Writes: the convention is a security-invoker Postgres function per write (RLS still applies inside it) that returns jsonb { status, row, action_id } and logs an actions row. The convention isn't universal: the owner's role still has direct insert/update grants on many tables, and some screens write settings and lists directly, so RLS, not the functions, is what stops anyone else.",
      "- Soft delete: rows get deleted_at and are filtered out; deletes are updates, so Undo can bring them back. Exceptions: a sealed Future Letter can be deleted outright, and Storage files of removed job attachments and letter pictures are purged only after the row is marked purged (that can't be undone).",
      "- Owner-managed lists (spend_categories, application_statuses, experience_categories): add, rename, reorder and remove (a soft delete) through functions that log every row they touch, so one Undo reverts a rename and every row it moved. spending, saved_spends and life_experiences still store the category as text; a deferred constraint trigger requires a new or changed value to name a list row, live or removed, so junk is refused while old rows keep a removed name. Deferred, so a multi-row Undo can run in any order. applications.status stays free text: nothing rejects an unknown status. The starting status ('applied') can be renamed but not removed; the last Recommendations category can't be removed.",
      "- The logical day: a day starts at 4 AM local time, fixed in code. In the browser it uses the device's clock (logicalToday); on the server and in SQL it uses settings.timezone (logicalDateIn; SQL takes local time minus 4 hours). A phone in another timezone than the setting can disagree with the server about which day it is between midnight and 4 AM.",
      "- Other settings with database checks: confidence_threshold 0.5 to 0.99, eod_from_hour 17 to 23 (default 22), the spending window (spending_since, spending_rolling_days). settings has no row id, so its changes are logged but not undoable.",
    ),
  },
  {
    key: "tech:undo",
    title: "Undo",
    text: lines(
      "Undo replays public.actions: each logged write keeps the row before and after. undo_action(id) (no id: the newest action that isn't an undo or redo) refuses unless the table is in undoable_table() and the live row still equals the action's after copy, compared as a whole row, so any later change to the row (even by another write) makes it a conflict and nothing changes. An insert is undone by soft-deleting the row; an update or delete by writing the before copy back. The undo is itself logged; undoing an undo is a Redo. Extra refusals: bringing back a weight on a day that already has a live one, and removing a saved food a live saved meal uses.",
      "",
      "undoable_table() lists: weights, breaks, food_log, saved_meals, leetcode_log, callbacks, notes, applications, foods, workouts, sets, exercises, application_reminders, runs, reminders, finance_transactions, checking_balances, vanguard_holdings, subscriptions, seasons, season_notes, phases, spending, life_experiences, eod_answers, callback_updates, chess_notes, saved_spends, application_resumes, resume_templates, resume_entries, resume_bullets, resume_skill_lines, job_attachments, spend_categories, application_statuses, experience_categories.",
      "",
      "- Multi-action writes (a rename that moves rows, a meal saved with its linked spending, a link moved between saved spendings) return every action id, and undo_actions(ids, main) reverts them all or none in one transaction. A priced or linked meal's spending row follows its food entry through the food_log_sync_spending trigger, so the food's Undo removes both.",
      "- Not undoable: settings (timezone, targets, EOD questions and start hour, spending window), About edits, Watch sources (deleting one is a hard delete; its watch_items go with it by cascade, and hiding is the reversible option), Home cards, Future Letters, extension tokens, Plaid connections and syncs, Inbox scans, Portfolio edits (they're commits to the site's repo) and purged files. A Google Calendar event chat added has its own Undo, which deletes the event (/api/google/events/undo).",
      "- The Claude connector's undo_last only touches its own kinds of rows: weights, food_log, saved_meals, foods, spending (not rows from a bank transaction), notes (Talos Improvements only), reminders, application_reminders, applications, callbacks, callback_updates, leetcode_log, chess_notes. 'last' is the newest such action in the log, whoever wrote it; if that's already an undo it stops there, so asking twice never walks further back. With an action_id it undoes that one write. It calls undo_action for one action only, never undo_actions, so a rename or other multi-row write can't be undone from Claude.",
    ),
  },
  {
    key: "tech:chat",
    title: "Chat agent",
    text: lines(
      "POST /api/chat (lib/agent/run.ts), owner session only, at most 20 messages a minute and 2,000 characters (a pasted Liftoff CSV up to 200,000). The same clientMsgId sent twice gets the first answer back; message_log keeps every message, its route, tool calls and cards.",
      "",
      "- Rules first, no model: a bare 90 to 400 number is a weigh-in; a saved meal's exact name or alias logs it; a pasted Liftoff CSV goes to import_liftoff; \"journal:\", \"content:\", \"talos:\" prefixes and those tabs' chips save the text as typed.",
      "- Otherwise one call to claude-haiku-5-5 (effort low, 20 s timeout, one retry). Context sent (loadCtx): today and the wall clock in settings.timezone, saved meals with ingredients and links, library foods, saved spendings, and the owner's live categories and statuses inside the tool schemas. Its text is discarded; only its tool calls count. A tab chip narrows the tools to that tab's.",
      "- Tools the model sees: weight (log_weight), food (log_food, log_saved_meal, save_meal, save_food), runs (log_run), recruiting (add_application, plan_application, update_application, log_callback), log_leetcode, add_note, reminders (add_reminder, add_long_term_reminder), add_event (Google Calendar, always confirmed), portfolio (portfolio_add_project, portfolio_set_timeline_month, portfolio_add_card, portfolio_set_hidden), money (log_spending, log_saved_spend, add_subscription, cancel_subscription), Recommendations (add_experience, complete_experience), and no_match (up to 3 readings when nothing fits). Code-only tools: import_liftoff, update_weight, update_meal, apply_food_update, apply_application_update, save_eod.",
      "- Checks, all in code: names resolved against the database, numbers and text must appear in what was typed (nothing estimated or filled in), range checks that raise an are-you-sure card (lib/validate.ts). A call saves only if its confidence is at least settings.confidence_threshold and leads the runner-up by 0.15, unless the owner named the tracker or picked its chip. Otherwise it becomes a \"did you mean\" card of up to 3 readings, each a pending_proposals row committed by /api/confirm. Picks are remembered (message_log.corrected_tab) and put first for a similar message next time, by word overlap.",
      "- EOD: the questions in Settings > End of day; the button shows from eod_from_hour until 4 AM. Journal and note answers are saved as typed, never sent to a model. A spending answer goes through one model call that must return amounts and words the owner typed; a tab's answer is read with that tab's chat tools, the same way as a chip. Nothing is written until Save EOD. A one-shot \"EOD: ...\" message is split the same way.",
      "- Other model calls: Inbox labels (claude-haiku-5-5), Nutrition label scans (claude-haiku-5-5, structured output; the photo is shrunk on the device and never stored, and nothing logs until the owner confirms), Learning (Architect claude-sonnet-5-5, Tutor claude-haiku-5-5), Behavioral Mocks (Architect and Grader picked in Settings from Haiku, Sonnet and Opus 5.5; defaults Sonnet and Haiku). The chat model is fixed in code.",
    ),
  },
  {
    key: "tech:connector",
    title: "Claude connector (MCP)",
    text: lines(
      "/api/mcp: Streamable HTTP, stateless (a fresh server per POST), JSON responses; GET and DELETE answer 405. Auth is either a ?token= query parameter compared in constant time with TALOS_MCP_TOKEN (how Claude connects), or an OAuth bearer access token (how Gemini connects); TALOS_MCP_TOKEN must be at least 32 characters or nothing passes either way. Without either, it answers 401 with WWW-Authenticate: Bearer resource_metadata=\"…/.well-known/oauth-protected-resource/api/mcp\", so OAuth clients find the flow. The tools run with the service key. Usage guidance for Claude is in connector/SKILL.md; the tools enforce the rules either way.",
      "",
      "- OAuth (lib/oauth, connector/GEMINI.md): stateless, no tables. Client registrations (RFC 7591 DCR at /api/oauth/register), consent requests, codes and tokens are HMAC-signed JSON, keyed by HKDF from TALOS_MCP_TOKEN, so rotating that token revokes every OAuth session too. DCR accepts only https redirect URIs on oauth-redirect.googleusercontent.com (Gemini), claude.ai or claude.com. /api/oauth/authorize requires PKCE S256, sends a signed-out visitor to /login and back, shows anyone but the owner (is_owner()) a 'belongs to someone else' page, and sends the owner to /oauth/consent (Allow or Cancel). Codes live 5 minutes, bound to the client, redirect URI and PKCE challenge; access tokens 1 hour, refresh tokens 90 days, both for this origin's /api/mcp only. With nothing stored, a code can be replayed within its 5 minutes (still needing the verifier), and an old refresh token keeps working until it expires; sessions can't be revoked one at a time.",
      "- Tools: log_weight, log_food, today_totals, list_saved_foods, save_saved_food, undo_last, week_overview, period_overview, day_rows, lift_history, log_spending, update_spending, spending_totals, add_talos_improvement, add_journal_entry, add_reminder, list_reminders, complete_reminder, add_application, update_application_status, log_callback, log_leetcode, list_redo_queue, add_to_redo_queue, clear_redo_item, interview_day_sheet, add_callback_note, recent_chess_games, chess_game_moves, write_chess_note.",
      "- Chess: recent_chess_games and chess_game_moves read the owner's last 3 months of chess.com archives live (this month and last refetched every call), through lib/chessFetch.ts; nothing is stored. write_chess_note saves a review note through set_chess_note: append (default) adds below the existing note after a blank line, replace overwrites it. A URL is matched by its chess.com game id against those months, and one that isn't the owner's is refused.",
      "- Custom tools: Claude writes new ones from a conversation with propose_tool, reading list_custom_tools and talos_schema first. Each is a row in custom_tools plus a PL/pgSQL function custom_tools.<name>(p_args jsonb), served after the code tools from the next request on. A proposal does nothing until the owner enables it in Settings > Custom tools (apply_custom_tool, owner only); each change is a new version, and enabling an older one rolls back. The body is quoted as one string, so enabling creates that one function and nothing else, and it runs as the service role: it reads and writes the data but can't alter or drop TALOS's tables.",
      "- Journals are write-only: add_journal_entry saves the owner's exact words to the work or personal journal (asking which when they didn't say), and no tool reads them. undo_last takes one back only by its receipt's action_id, and only if add_journal_entry wrote it; journal entries are described by kind, never by text.",
      "- Every write takes source_text, the owner's exact words; it's stamped on the actions rows the write made. Results are saved (with a receipt: table, row_id, logical_date, action_id), needs_input (a question), refused (a reason and code) or error (never to be reported as saved).",
      "- confirmGate: anything to approve goes into one question ending in a confirm_token, a 12-hex SHA-256 of the tool, the exact question and the write as it would be made now. A yes is confirmed true plus that token. Each call recomputes both, so if the data changed since, the token no longer matches and it asks again. The token proves the question was shown, not that the owner typed yes: that relies on Claude following the instructions.",
      "- Days: log_weight, log_food and log_spending write to today by default, or a date up to 7 days back. Today and yesterday save at once; 2 to 7 days back asks first, naming the day; older and future days are refused, naming the TALOS tab to use. Any date the owner wrote out (\"Dec 3\") must match the day being saved, or it asks. Other tools have their own ranges (dayArg).",
      "- It asks before: a past day that already has a weight (a yes replaces it), estimates (food ranges from a photo or a restaurant meal; the midpoint is saved with the range and is_estimate), a plain number as money or a label not in the owner's words, spending over $1,000, duplicate applications or callbacks, putting a problem on the redo queue, and saving a saved meal or food. It refuses: unknown spending categories (listing the owner's), bank-sourced spending edits, journals and bank data (never read), and changing saved meals (done in TALOS).",
      "- No category given to log_spending: guessed from words that nearly always mean one (\"uber\", \"trader joe's\") or a category name the owner made, else Other; the receipt says it guessed.",
    ),
  },
  {
    key: "tech:jobs",
    title: "Background jobs",
    text: lines(
      "pg_cron runs in UTC. Each tick is a SQL function that reads two Vault secrets, watch_refresh_url and watch_cron_secret, and POSTs to an app route with pg_net, Bearer watch_cron_secret; the route compares it with WATCH_CRON_SECRET. With either Vault secret missing, the tick does nothing.",
      "",
      "- watch-refresh, every 15 min: /api/watch/refresh fetches each enabled Watch source whose every_minutes has passed (2 min slack). A failed fetch keeps the last snapshot and records the error. Transit isn't scheduled; it's fetched live while its card is open.",
      "- watch-calendar, every 5 min: the same route, Google Calendar sources only.",
      "- inbox-scan, every 15 min, only while Inbox updates is on: /api/inbox/scan searches Gmail (read-only scope) since the last scan with 30 min overlap, labels up to 25 new emails per run with claude-haiku-5-5, checks the company really appears in the email, and stores pending updates. Nothing in Applications changes until the owner taps yes.",
      "- weekly-email, every 15 min: /api/email/weekly sends when it's the owner's send day, at or after their send hour in settings.timezone, and it hasn't gone out that day. It is sent from the owner's own Gmail (gmail.send scope) to themselves.",
      "- push-tick, every 5 min: /api/push/tick (lib/push/runTick.ts) sends Web Push with web-push and the VAPID keys to every device in push_subscriptions. Nothing is sent in quiet hours (push_settings, settings.timezone); what came due waits for them to end. Overdue: open reminders due before today (4 AM day), all due ones in one notification, repeated every repeat_hours. Digest: the to-apply list (open_application_reminders) once a day at digest_at, within 2 hours of it (or of quiet hours ending). Chess: this month's chess.com archive (and last month's on the 1st, UTC); the first run only records the newest game (chess_since), then each newer game is announced once. push_log records every send. A push service answering 404 or 410 soft-deletes that subscription. The service worker (public/sw.js) shows notifications and opens their link; it has no fetch handler and caches nothing.",
      "- future-letters, every 15 min, only when a letter is due, an opened one hasn't been emailed, or a deleted letter's pictures need removing: /api/letters/deliver opens due letters and emails up to 10 per tick through Gmail; a failed email is recorded and retried. Letters also open when read, so a late cron doesn't delay them in the app.",
      "- plaid-daily-sync, 07:00 UTC: /api/plaid/sync. Plaid's webhook (/api/plaid/webhook, signature verified) also triggers syncs.",
      "- finance-snapshot, 07:30 UTC (3:30 AM Boston in summer, 2:30 in winter, before the 4 AM rollover): a SQL function, no HTTP, writes the day's net-worth snapshot.",
      "- friday-work-journal, 12:00 UTC Fridays: adds an \"Update your work journal\" reminder unless an identical one is still open. It's the only recurring reminder; others are one-off.",
      "- Env vars (names only): ANTHROPIC_API_KEY, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY, WATCH_CRON_SECRET, TALOS_MCP_TOKEN, TALOS_EXTENSION_ID, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, PLAID_CLIENT_ID, PLAID_SECRET, PLAID_ENV, PLAID_WEBHOOK_URL, PLAID_REDIRECT_URI, MBTA_API_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, PORTFOLIO_BASE_URL, PORTFOLIO_ADMIN_USERNAME (or PORTFOLIO_ADMIN_USER), PORTFOLIO_ADMIN_PASSWORD, and the three NEXT_PUBLIC_FLAG_ variables.",
    ),
  },
  {
    key: "tech:integrations",
    title: "Integrations",
    text: lines(
      "- Google (one OAuth connection, Settings): Calendar read for Watch; Calendar write for chat's add_event (confirmed first, its own Undo) and the Watch calendar card's add, change and delete; Gmail read-only for Inbox updates; Gmail send for the weekly email and Future Letters. Tokens are kept server-side (google_auth).",
      "- Plaid: checking transactions, a daily checking balance and (behind the Vanguard flag) holdings, written to finance_transactions, checking_balances and vanguard_holdings with the service key. Read-only at the bank; access tokens are never readable from the browser. Items are tied to PLAID_ENV, so sandbox and production Items don't mix.",
      "- chess.com: the public API, read live for one username fixed in lib/chess.ts. Games aren't stored; only the owner's notes on them are. /api/chess reads the last few monthly archives for the tab; /api/chess/export lists every month and reads one month per request, so Chess's Export goes through them one at a time. Both share a cache of archives (finished months for 6 hours, this month and last for a minute).",
      "- Watch sources: ESPN (teams, news), Hacker News (Algolia) and RSS feeds, a public new-grad job listings file on GitHub, Open-Meteo weather (Photon for place search), the MBTA API (MBTA_API_KEY), newsletters read from their public pages, and Google Calendar. Read-only.",
      "- Portfolio: the site's own editor API (PORTFOLIO_*). Each save replaces one JSON file in the site's repo, which Netlify rebuilds in about 1 to 2 minutes. Nothing is deleted there; hiding is the only removal. Not undoable from TALOS.",
      "- Chrome extension: capture (an application or a to-apply item, with duplicates caught) plus Undo of its own capture. After a save, the next resume PDF downloaded from Overleaf within 2 hours is fetched again from Overleaf (with the owner's Overleaf sign-in) and attached to that job through /api/extension/resume and attach_resume_pdf, with Undo in its notification. It reads only Overleaf PDF downloads; it never reads the Downloads folder.",
    ),
  },
  {
    key: "tech:exports",
    title: "Exports and backups",
    text: lines(
      "- Download backup (Settings > Data): one JSON file of every row, soft-deleted ones included, of every table in lib/backupTables.ts. tests/unit/backup.test.ts fails when the migrations have a table that's neither there nor in lib/backupExcluded.ts with its reason. The file starts with metadata: exported_at; latest_migration, the newest file in supabase/migrations when the app was built (next.config.ts stamps it as TALOS_LATEST_MIGRATION), which says what schema the app expects, not what's applied; row counts per table; and the exclusions with their reasons.",
      "- Left out of the backup: actions and extension_capture_actions (the Undo log), message_log and message_followups (the chat log), pending_proposals and pending_inbox_updates (short-lived queues), inbox_messages (the Inbox scan's memory of what it classified), watch_items (fetched from outside), lc_catalog (reference data), and the tables the owner's session can't read by design: extension_tokens, google_auth, plaid_items, future_letter_ids. Future Letters: every letter's dates, but the body only of opened letters (through opened_letters(), which also opens any that just came due); the file says how many sealed bodies it lacks. Storage files (resume PDFs, attachments, letter pictures) aren't in it, only the rows that point to them.",
      "- A table whose read fails is never dropped silently: Settings names it with Retry and \"Download without them\", and a file downloaded without them lists them under failed.",
      "- There is no restore. Nothing in the app reads a backup back; loading one would be by hand.",
      "- Export review packet (Settings): markdown of the last 4 weeks for an outside review; numbers and the owner's words only; archived tabs left out.",
      "- Settings > Export: several tabs' own \"Copy as markdown\" exports joined into one copy, each section headed with its order (newest or oldest first). Weight and Lifts together come out as one combined export.",
      "- Per-tab exports: markdown to the clipboard or CSV download. Each tab's export is one definition in lib/exports (its label, order, loader, option and add-on), which both its own sheet and Settings > Export read; the sheet reads the tab's whole history from Supabase when it opens. Chess's is built from chess.com instead: every game since CHESS_EXPORT_FROM (lib/chessExportFrom.ts; only the months from then are fetched), newest first, with the owner's note on each; a month that can't be read stops the export with its name rather than being left out, and Include PGN adds each game's moves.",
      "- Copy on this page: the General view as plain text, or the Technical view as markdown sections.",
    ),
  },
  {
    key: "tech:limits",
    title: "Known limits and caveats",
    text: lines(
      "- Estimates vs exact: chat never estimates. Food estimates come only from the connector, saved as the range's midpoint with the range beside it. Lifts' 1RM is the Epley-style formula (weight × (1 + reps ÷ 30)). Totals are sums of the owner's entries; nothing is interpolated.",
      "- Fixed in code: the 4 AM day start, the chat and Learning models, the chess.com account, the connector's 7-day window, the archivable tab list, the bottom bar, Watch's time-of-day card order (lib/watch/schedule.ts names specific cards), and the single recurring reminder. No longer fixed (now owner-managed): spending categories, application statuses, Recommendations categories, the spending window and the EOD start hour.",
      "- Silent fallbacks: a section that can't load says \"Failed\" with Retry. Chat still works without saved spendings or owner lists if those can't be read (it offers the starting lists; the database still checks). About shows the built-in text if edits can't load, and refuses to save then. The weekly email, letters and Plaid sync do nothing when their Vault secrets or env vars are missing. A Watch fetch that fails shows the last good snapshot.",
      "- Resume bullet line fit (lib/bulletFit, components/resume/BulletFit.tsx): an estimate, not a TeX run. It sets a bullet's text in Computer Modern metrics (rm, bold, italic, generated from the AMS AFM files) at the size and width read from the template's preamble (written for Jake's Resume; anything it can't read falls back to Jake's values), then breaks lines as TeX's first ragged-right pass would, with no hyphenation. Markup beyond the usual bullet macros keeps only its text, and a template in another font is estimated as if it were Computer Modern. Bullets within about 2 characters of a line's end are flagged \"Nearly full\", since that's inside the estimate's error. Telling it how many lines a bullet really took in Overleaf bounds that template's line width (resume_templates.line_fit, {min, max} in points, undoable), and every bullet's estimate follows.",
      "- Security model: the connector's URL token and the cron secret are each a single shared secret with full access through the service key. A connector OAuth access token gives the same access, but only the owner can approve one. The proxy admits any signed-in user; only RLS and is_owner() keep data owner-only.",
      "- Testing: unit tests (vitest) cover pure logic and wiring; tests/db reads production inside a rolled-back transaction; tests/http and tests/live hit real endpoints. Screens are not tested in a browser automatically.",
      "- Migrations: whether every file in supabase/migrations is applied isn't visible from the app. Check with `npx supabase migration list`.",
    ),
  },
  {
    key: "tech:dev",
    title: "Dev workflow",
    text: lines(
      "- Rules live in CLAUDE.md (and AGENTS.md for Next.js 16). Changes are made in git worktrees, one branch per change; the main checkout never switches branches.",
      "- Builders: background Claude Code sessions started with `npm run builder -- start <name> <brief.md>`, each in .claude/worktrees/<name>. They commit, never push or merge; `builder -- wait` signals when one ends. Reviews are done by builders too. `npm run cleanup` lists worktrees that are safe to remove.",
      "- `npm run dev` picks the port: 3000 for the main checkout, 3001 and up per worktree (~/.talos/ports.json).",
      "- Checks before a commit: `npx tsc --noEmit` and `npm run test:unit`. There are no hooks and no linter. `npm run test:db` reads the production database inside a transaction that never commits.",
      "- Migrations: new files only, dated after the newest applied one; never edit an applied one. The owner applies them with `npx supabase db push`. A migration that adds an undoable table copies the latest undoable_table() and adds to it.",
    ),
  },
];
