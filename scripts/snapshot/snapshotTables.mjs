// The tables a before/after snapshot covers: every recruiting table, every table a Phase 9
// migration created or changed (docs/recruiting/9i-inventory.md), and Weight's (10F). For each,
// the columns that make up a row's stable reference: its key within the user, user_id, created_at and, for a row that
// points at a stored file, the file's path. Nothing else is read: no names, notes or bodies.
//
// key: unique within one user. created: null where the table has no creation time. deleted: the
// soft-delete column, null where rows are never soft-deleted. path: { column, bucket } for a file.
const t = (name, more = {}) => ({ name, key: ["id"], created: "created_at", deleted: "deleted_at", path: null, ...more });

export const snapshotTables = [
  t("applications"),
  t("application_reminders"),
  t("application_statuses"),
  t("application_status_stages"),
  t("opportunity_details"),
  t("callbacks"),
  t("callback_updates"),
  t("interview_events"),
  t("interview_event_changes"),
  t("prep_activity_types"),
  t("prep_entries"),
  t("leetcode_log"),
  t("mock_sessions"),
  t("prep_completions", { key: ["curriculum_id", "session"], created: null, deleted: null }),
  t("contacts"),
  t("contact_opportunities"),
  t("contact_interactions"),
  t("reminders"),
  t("application_resumes", { path: { column: "pdf_path", bucket: "resumes" } }),
  t("job_attachments", { path: { column: "file_path", bucket: "job-attachments" } }),
  t("documents"),
  t("document_versions", { path: { column: "file_path", bucket: "documents" } }),
  t("opportunity_documents", { path: { column: "file_path", bucket: "documents" } }),
  t("resume_templates"),
  t("resume_entries"),
  t("resume_bullets"),
  t("resume_skill_lines"),
  t("settings", { created: null, deleted: null }),
  t("inbox_scan", { created: null, deleted: null }),
  t("pending_inbox_updates", { deleted: null }),
  t("account_access", { key: ["user_id"], created: null, deleted: null }),
  t("user_features", { key: ["feature"], created: null, deleted: null }),
  t("home_cards", { created: null, deleted: null }),
  t("actions", { deleted: null }),
  // Weight's records, for 10F's before/after.
  t("weights"),
  t("notes"),
  t("phases"),
  t("breaks"),
];

