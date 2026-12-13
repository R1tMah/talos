import type { ChecklistFacts } from "./ChecklistFacts";
import { checklistDone } from "./checklistDone";
import { checklistItems } from "./checklistItems";
import type { ChecklistItem, DeviceKind, OnboardingState } from "./types";

export interface DesktopSetupInput {
  kind: DeviceKind | null;
  state: Pick<OnboardingState, "step" | "checklistDismissed"> | null;
  aiOff: boolean | null;
  applicationsArchived: boolean | null;
  facts: ChecklistFacts | null;
}

/**
 * Desktop-only setup suggestions pinned to Settings and mirrored by the Settings tab dot.
 * Returns [] until every state signal has resolved so nothing flashes before initial load,
 * and returns [] on mobile, mid-onboarding, once dismissed, or once every applicable item
 * is complete.
 */
export function desktopSetupItems({ kind, state, aiOff, applicationsArchived, facts }: DesktopSetupInput): ChecklistItem[] {
  if (kind !== "computer" || !state || aiOff === null || applicationsArchived === null || !facts) return [];
  if (state.step !== "done" || state.checklistDismissed) return [];
  return checklistItems("computer", !applicationsArchived, aiOff).filter((item) => !checklistDone(item, facts));
}
