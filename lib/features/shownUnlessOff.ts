import type { Feature } from "./Feature";

/** False only when the switches were read (useFeatures) and this one is off. */
export const shownUnlessOff = (on: ReadonlySet<Feature> | null, feature: Feature) => on === null || on.has(feature);
