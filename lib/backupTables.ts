import type { Database } from "./database.types";

/**
 * Every table Download backup reads, all rows, soft-deleted ones included (they're part of
 * the history Undo can restore). Each table in the migrations is either here or in
 * BACKUP_EXCLUDED with its reason; tests/unit/backup.test.ts fails on one that's in neither.
 */
export const BACKUP_TABLES = [
  "settings", "home_cards", "dashboard_order", "tracker_groups", "about_edits", "api_usage",
  "weights", "phases", "breaks", "daily_targets", "macro_targets",
  "food_log", "foods", "saved_meals", "saved_meal_items",
  "leetcode_log", "prep_completions",
  "applications", "application_statuses", "application_status_stages", "opportunity_details", "application_reminders", "reminders", "recurring_reminders", "recurring_reminder_occurrences", "callbacks", "callback_updates", "notes", "journals",
  "interview_events", "interview_event_changes", "prep_activity_types", "prep_entries",
  "runs", "workouts", "sets", "exercises", "plans", "plan_exercises", "workout_log",
  "finance_transactions", "checking_balances", "vanguard_holdings", "net_worth_snapshots",
  "spending", "spend_categories", "saved_spends", "subscriptions",
  "curriculums", "curriculum_modules", "module_messages",
  "mock_sessions", "mock_questions", "mock_answers", "mock_settings",
  "life_experiences", "experience_categories", "chess_notes",
  "seasons", "season_notes", "season_journals", "season_endings", "eod_questions", "eod_answers",
  "resume_templates", "application_resumes", "resume_entries", "resume_bullets", "resume_skill_lines",
  "job_attachments", "documents", "document_versions", "opportunity_documents",
  "contacts", "contact_opportunities", "contact_interactions",
  "custom_tools", "feedback", "beta_candidates", "beta_candidate_entries",
  "watch_sources", "weekly_email", "push_settings", "inbox_scan",
  "health_setup",
  // Encrypted journal and Season text is backed up as stored; these wrapped keys are what opens it
  // again (with a passkey or the recovery key), so a restored backup still reads.
  "private_journal_keys", "private_journal_passkeys",
  // Every letter's dates; bodies only of opened letters (lib/backup.ts).
  "future_letters",
] as const satisfies readonly (keyof Database["public"]["Tables"])[];
