/**
 * The tables a first entry can land in, whatever the path: Chat and the connector both write
 * through the same functions. Each has created_at and deleted_at.
 */
export const ENTRY_TABLES = [
  "weights",
  "food_log",
  "leetcode_log",
  "runs",
  "applications",
  "callbacks",
  "notes",
  "spending",
  "subscriptions",
  "life_experiences",
  "workout_log",
] as const;
