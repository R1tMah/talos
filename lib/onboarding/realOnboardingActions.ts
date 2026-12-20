import { readPushDevice } from "@/lib/readPushDevice";
import { loadSeasons, seasonsApi } from "@/lib/seasonsData";
import { settingsApi } from "@/lib/settingsData";
import { subscribePush } from "@/lib/subscribePush";
import type { OnboardingActions } from "./OnboardingActions";
import { onboardingStore } from "./onboardingStore";

export const realOnboardingActions: OnboardingActions = {
  preview: false,
  store: onboardingStore,
  saveDashboard: (dash) => dash.done(),
  loadSeasons: () => loadSeasons(),
  seasons: seasonsApi,
  setTargets: (calories, protein) => settingsApi.setTargets(calories, protein),
  setTimezone: (timezone) => settingsApi.update({ timezone }),
  enablePush: () => subscribePush(),
  readPushDevice: () => readPushDevice().then((d) => d.state),
  async openChat(say, push) {
    push(say ? `/chat?say=${encodeURIComponent(say)}` : "/chat");
  },
};
