import { connectWithSession } from "@/lib/extension/connectWithSession";
import { readPushDevice } from "@/lib/readPushDevice";
import { settingsApi } from "@/lib/settingsData";
import { subscribePush } from "@/lib/subscribePush";
import type { OnboardingActions } from "./OnboardingActions";
import { onboardingStore } from "./onboardingStore";
import { saveStartingTabs } from "./saveStartingTabs";

export const realOnboardingActions: OnboardingActions = {
  preview: false,
  store: onboardingStore,
  saveTabs: (picked) => saveStartingTabs(picked),
  saveDashboard: (dash) => dash.done(),
  setTargets: (calories, protein) => settingsApi.setTargets(calories, protein),
  setTimezone: (timezone) => settingsApi.update({ timezone }),
  enablePush: () => subscribePush(),
  readPushDevice: () => readPushDevice().then((d) => d.state),
  async emailLink() {
    const res = await fetch("/api/onboarding/email-link", { method: "POST" }).catch(() => null);
    const out = ((await res?.json().catch(() => null)) ?? {}) as { error?: string };
    return { ok: !!res?.ok, error: out.error };
  },
  async connectExtension() {
    const result = await connectWithSession(window.location.origin);
    if (result.status === "connected") await onboardingStore.tickChecklist(["extension"]).catch(() => {});
    return result;
  },
  async openChat(say, push) {
    push(say ? `/chat?say=${encodeURIComponent(say)}` : "/chat");
  },
};
