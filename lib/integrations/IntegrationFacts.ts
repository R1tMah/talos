import type { ChecklistItem } from "@/lib/onboarding/types";

/** What can be read about the optional extras; a fact is null until read or when its read failed. */
export interface IntegrationFacts {
  /** Onboarding's saved ticks, from any device ([] when onboarding is off). */
  saved: readonly ChecklistItem[];
  /** The user has an extension token that isn't revoked. */
  extensionToken: boolean | null;
  /** Claude or Gemini has written for this user (it stamps source_text on every actions row). */
  connectorUsed: boolean | null;
}
