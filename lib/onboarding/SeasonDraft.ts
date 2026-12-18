import type { Season } from "@/lib/seasonsData";

/**
 * What the season form holds before it's saved. OnboardingFlow keeps it, so Back to the intro
 * and forward again finds everything as it was typed.
 */
export interface SeasonDraft {
  /** The season already saved for this user: undefined until looked for, null when there's none. */
  existing: Season | null | undefined;
  name: string;
  /** YYYY-MM-DD, or "" for none. */
  starts: string;
  ends: string;
  mode: "goals" | "free";
  opening: string;
  /** An id each, so removing a goal doesn't hand its height (or focus) to the next one. */
  goals: { id: number; text: string }[];
  freeText: string;
}
