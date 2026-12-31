/**
 * Whether a season has ended: its end date is before `today`, the logical day (4 AM rule, on this
 * device's clock or `logicalDateIn` the user's timezone). The end date itself is still part of the
 * season. A season with no end date never ends.
 */
export const seasonEnded = (endsOn: string | null, today: string): boolean => endsOn != null && endsOn < today;
