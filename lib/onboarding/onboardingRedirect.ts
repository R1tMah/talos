import type { OnboardingState } from "./types";

/**
 * Where to send a signed-in user who is on `pathname`, or null to leave them there.
 *
 * Only the start screen ("/" or its destination "/tabs") redirects into onboarding: that's
 * where reopening the app lands. Other screens stay reachable mid-onboarding (Settings > Tabs
 * from the "Change?" link, say) and show a way back instead.
 */
export function onboardingRedirect(state: Pick<OnboardingState, "step" | "path">, pathname: string): string | null {
  if (state.step === "install" || state.step === "signup") return null; // signed out: the proxy has it
  // Straight to Home: "/" would only redirect there, one more round trip on the way out of setup.
  if (state.step === "done" || state.step === "first_log") return pathname === "/onboarding" ? "/tabs" : null;
  if (pathname !== "/" && pathname !== "/tabs") return null;
  return "/onboarding";
}
