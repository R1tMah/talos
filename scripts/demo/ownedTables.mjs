// Every user-owned table, as 20261211100000_user_ownership.sql lists them. A table added
// later and not listed here keeps its demo rows on --reset; tests/unit/demoSeed.test.ts
// checks the list against that migration.
export const OWNED_TABLES = [
  "about_edits", "actions", "api_usage", "application_reminders", "application_resumes",
  "application_statuses", "applications", "breaks", "callback_updates", "callbacks",
  "checking_balances", "chess_notes", "curriculum_modules", "curriculums", "custom_tools",
  "daily_targets", "eod_answers", "eod_questions", "exercises", "experience_categories",
  "extension_capture_actions", "extension_tokens", "finance_transactions", "food_log", "foods",
  "future_letter_ids", "future_letters", "google_auth", "home_cards", "inbox_messages",
  "inbox_scan", "job_attachments", "leetcode_log", "life_experiences", "message_followups",
  "message_log", "mock_answers", "mock_questions", "mock_sessions", "mock_settings",
  "module_messages", "net_worth_snapshots", "notes", "pending_inbox_updates", "pending_proposals",
  "phases", "plaid_items", "plan_exercises", "plans", "prep_completions", "push_log",
  "push_settings", "push_subscriptions", "reminders", "resume_bullets", "resume_entries",
  "resume_skill_lines", "resume_templates", "runs", "saved_meal_items", "saved_meals",
  "saved_spends", "season_notes", "seasons", "sets", "settings", "spend_categories", "spending",
  "subscriptions", "vanguard_holdings", "watch_items", "watch_sources", "weekly_email",
  "weights", "workout_log", "workouts",
];
