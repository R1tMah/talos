import { daysBetween, logicalToday } from "@/lib/date";
import type { ChecklistItem, LogPath, OnboardingState } from "./types";

/**
 * The other logging path to offer today, or null. Offered on day 2 or 3 (the first log's
 * day is day 1, by the 4 AM rule) and only while the banner has never been shown: once it has
 * been shown or dismissed, never again. Never the connector while the user's AI is off or
 * once the connector is already marked done.
 */
export function secondPathOffer(
  state: Pick<OnboardingState, "step" | "path" | "firstLogAt" | "banner"> & { checklistDone?: readonly ChecklistItem[] },
  now: Date,
  aiOff = false,
): LogPath | null {
  if (state.step !== "done" || state.banner !== "unseen" || !state.path || !state.firstLogAt) return null;
  const day = daysBetween(logicalToday(new Date(state.firstLogAt)), logicalToday(now)) + 1;
  if (day < 2 || day > 3) return null;
  if (state.path === "chat") return aiOff || state.checklistDone?.includes("connector") ? null : "connector";
  return "chat";
}
