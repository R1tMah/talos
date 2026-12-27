// Every user-owned table. A table not listed here keeps its demo rows on --reset;
// scripts/check-demo-seed.mjs fails when one is missing, and tests/unit/demoSeed.test.ts checks
// both lists against the migrations.

// As 20261211100000_user_ownership.sql lists them.
export const OWNERSHIP_TABLES = [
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

// Created with a user_id after that migration.
export const LATER_TABLES = ["account_access", "api_caps", "app_errors", "application_status_stages", "beta_candidate_entries", "beta_candidates", "contact_interactions", "contact_opportunities", "contacts", "dashboard_order", "document_versions", "documents", "feedback", "health_setup", "interview_event_changes", "interview_events", "invites", "journals", "macro_targets", "onboarding", "onboarding_events", "opportunity_details", "opportunity_documents", "prep_activity_types", "prep_entries", "private_journal_keys", "private_journal_passkeys", "recurring_reminder_occurrences", "recurring_reminders", "season_journals", "tracker_groups", "user_features"];

export const OWNED_TABLES = [...OWNERSHIP_TABLES, ...LATER_TABLES];
