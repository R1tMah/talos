/**
 * What onboarding's Career area turns on: what any job search uses, whatever the profession.
 * The software-engineering prep trackers (lib/SPECIALIST_TABS.ts) are never here: someone who
 * wants them turns them on from their own section of the tracker picker. The general preparation
 * log (9E-02) isn't a tab of its own: its card follows Applications (lib/groupableCards.ts).
 */
export const CAREER_INTENT_TABS: readonly string[] = ["applications", "callbacks"];
