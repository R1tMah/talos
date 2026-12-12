import { onboardingRedirect } from "./onboardingRedirect";
import type { OnboardingState } from "./types";

/**
 * Where to go once signed in: straight to setup when it isn't finished. Going to `next` and
 * letting OnboardingGate redirect from there showed the home screen for a moment first. If the
 * state can't be read, `next` it is, and the gate still catches it.
 */
export async function afterSignIn(next: string, getState: () => Promise<Pick<OnboardingState, "step" | "path">>): Promise<string> {
  try {
    return onboardingRedirect(await getState(), next) ?? next;
  } catch {
    return next;
  }
}
