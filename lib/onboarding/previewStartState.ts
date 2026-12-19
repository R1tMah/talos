import { NO_HEALTH_SETUP } from "@/lib/health/NO_HEALTH_SETUP";
import type { OnboardingScreen } from "./onboardingScreens";
import { screenStep } from "./screenStep";
import type { DeviceKind, OnboardingState } from "./types";

/**
 * A made-up user for the owner's preview, as if they had reached `screen`. "Get in shape" is
 * picked so health setup is part of it; startedOn is set so the preview never records a
 * start (the real one writes the timezone).
 */
export function previewStartState(screen: OnboardingScreen, kind: DeviceKind): OnboardingState {
  const step = screenStep(screen);
  return {
    step,
    path: null,
    firstLogAt: null,
    tabs: [],
    banner: "unseen",
    intents: screen === "intent" ? [] : ["shape"],
    intentOther: null,
    startedOn: kind,
    checklistDone: [],
    checklistDismissed: false,
    seasonBannerDismissed: false,
    health: NO_HEALTH_SETUP,
  };
}
