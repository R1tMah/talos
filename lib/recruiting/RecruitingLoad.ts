/**
 * What a 9E loader returns. "unavailable": this database doesn't have the tables yet
 * (20261224210000_interview_events_prep_log not applied), so a screen hides the feature rather
 * than fail. "failed": the read failed; `reason` names the table or function, never a record.
 */
export type RecruitingLoad<T> = { status: "ready"; data: T } | { status: "unavailable" } | { status: "failed"; reason: string };
