import type { OnboardingState } from "./types";

/**
 * Where to send a signed-in user who is on `pathname`, or null to leave them there.
 *
 * Only the start screen ("/", the manifest's start_url) redirects into onboarding: that's
 * where reopening the app lands. Other screens stay reachable mid-onboarding (Settings > Tabs
 * from the "Change?" link, say) and show a way back instead. The exception is logging in
 * Chat: on the first-log step with the Chat path picked, "/" is where the work happens.
 */
export function onboardingRedirect(state: Pick<OnboardingState, "step" | "path">, pathname: string): string | null {
  if (state.step === "install" || state.step === "signup") return null; // signed out: the proxy has it
  if (state.step === "done") return pathname === "/onboarding" ? "/" : null;
  if (pathname !== "/") return null;
  if (state.step === "first_log" && state.path === "chat") return null;
  return "/onboarding";
}
