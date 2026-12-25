import { NO_HEALTH_SETUP } from "@/lib/health/NO_HEALTH_SETUP";
import { intentTabs } from "./intentTabs";
import type { OnboardingScreen } from "./onboardingScreens";
import { screenStep } from "./screenStep";
import type { DeviceKind, OnboardingState } from "./types";

/**
 * A made-up user for the owner's preview, as if they had reached `screen`. "Health & fitness" is
 * picked so health setup is part of it (Career instead when starting at the Career setup), and past the tracker screen its trackers are on, as if
 * left as they opened, so health setup has its settings to show; startedOn is set so the preview never records a
 * start (the real one writes the timezone).
 */
export function previewStartState(screen: OnboardingScreen, kind: DeviceKind): OnboardingState {
  const step = screenStep(screen);
  return {
    step,
    path: null,
    firstLogAt: null,
    tabs: PAST_TRACKERS.includes(screen) ? intentTabs(["shape"]) : [],
    banner: "unseen",
    intents: screen === "intent" ? [] : screen === "career" ? ["job"] : ["shape"],
    intentOther: null,
    startedOn: kind,
    checklistDone: [],
    checklistDismissed: false,
    seasonBannerDismissed: false,
    health: screen === "health_focus" || screen === "intent" ? NO_HEALTH_SETUP : { ...NO_HEALTH_SETUP, focus: ["weight", "nutrition", "strength"] },
  };
}

const PAST_TRACKERS: readonly OnboardingScreen[] = ["health", "notifications", "laptop", "phone"];
