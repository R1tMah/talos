export const FEATURES_CHANGED = "talos:features";

/** Tells every mounted useFeatures to read again, after Settings flips a switch. */
export const announceFeatures = () => window.dispatchEvent(new Event(FEATURES_CHANGED));
