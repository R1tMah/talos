/**
 * The kinds a new event offers, in picker order: the steps most hiring processes have, in any
 * field (roadmap 9E-01), in plain words. Stored as typed, so an existing user's 'OA',
 * 'Interview' and 'Recruiter' rows stay exactly as they are.
 */
export const EVENT_KIND_DEFAULTS = ["Recruiter screen", "Assessment", "Interview", "Follow-up"] as const;
