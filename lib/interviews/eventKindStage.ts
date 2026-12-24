// No "use client": pure, so it's unit tested.

import type { EventKindStage } from "./InterviewEvent";

// Exact names only (any case): the defaults and the kinds callbacks used before 9E. 'OA' keeps
// reading as an assessment and 'Recruiter' as a screen. Anything else is the user's own kind.
const STAGES: Record<string, Exclude<EventKindStage, null>> = {
  "recruiter screen": "screen",
  recruiter: "screen",
  assessment: "assessment",
  oa: "assessment",
  interview: "interview",
  "follow-up": "follow_up",
};

/** The stage a kind counts as (outcome metrics, grouping), or null for a kind of the user's own. */
export const eventKindStage = (kind: string): EventKindStage => STAGES[kind.trim().toLowerCase()] ?? null;
