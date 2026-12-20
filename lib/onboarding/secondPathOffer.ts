import { daysBetween, logicalToday } from "@/lib/date";
import type { OnboardingState } from "./types";

/**
 * Whether to offer in-app logging today ("chat"), or null. Only to someone whose first entry
 * came from Claude or Gemini, on day 2 or 3 (the first log's day is day 1, by the 4 AM rule),
 * and only while the banner has never been shown. The connector itself is never pushed here:
 * it's optional, found in Settings > Integrations.
 */
export function secondPathOffer(state: Pick<OnboardingState, "step" | "path" | "firstLogAt" | "banner">, now: Date): "chat" | null {
  if (state.step !== "done" || state.banner !== "unseen" || state.path !== "connector" || !state.firstLogAt) return null;
  const day = daysBetween(logicalToday(new Date(state.firstLogAt)), logicalToday(now)) + 1;
  return day < 2 || day > 3 ? null : "chat";
}
