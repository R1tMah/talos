import type { DeviceKind, OnboardingState } from "./types";

/**
 * Whether the home screen offers the setup checklist card: setup is finished, it started on
 * the other kind of device, and the card wasn't dismissed. (The card itself stays away once
 * everything on it is done.) Anyone who finished before the starting device was kept
 * (startedOn null) never sees it.
 */
export function checklistCardShown(state: Pick<OnboardingState, "step" | "startedOn" | "checklistDismissed">, here: DeviceKind): boolean {
  return state.step === "done" && state.startedOn !== null && state.startedOn !== here && !state.checklistDismissed;
}
