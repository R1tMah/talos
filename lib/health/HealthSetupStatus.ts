/**
 * Where a user's health setup is. "not_started" also covers backing out of it to the trackers;
 * "later" is Configure later, "skipped" is Skip. Stored (health_setup.status): don't rename.
 */
export type HealthSetupStatus = "not_started" | "in_progress" | "later" | "skipped" | "done";
