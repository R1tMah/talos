/** Weekly paces in lb/week, the ones MyFitnessPal offers: up to 2 lb a week down, 1 lb a week up. */
export const WEIGHT_PACES = {
  lose: [0.5, 1, 1.5, 2],
  gain: [0.5, 1],
} as const;
