import type { DeviceState } from "@/lib/push/deviceState";
import type { OnboardingActions } from "./OnboardingActions";
import type { OnboardingStore } from "./types";

/**
 * The owner's preview: every action is faked on `store` (in memory), none touches the database,
 * settings, push or email. `readDevice` is the one read allowed through, so the notifications
 * screen shows what this device would really see until the fake "Allow" turns them on.
 */
export function previewOnboardingActions(store: OnboardingStore, readDevice: () => Promise<DeviceState>): OnboardingActions {
  let pushOn = false;
  return {
    preview: true,
    store,
    saveTabs: async (picked) => {
      await store.setTabs([...picked]);
      return true;
    },
    saveDashboard: async (dash) => {
      dash.cancel();
      return true;
    },
    setTargets: async () => ({ status: "saved" }),
    setTimezone: async () => {},
    enablePush: async () => {
      pushOn = true;
      return "subscribed";
    },
    readPushDevice: async () => (pushOn ? "on" : readDevice()),
    emailLink: async () => ({ ok: true }),
    connectExtension: async () => {
      await store.tickChecklist(["extension"]);
      return { status: "connected", version: "preview" };
    },
    openChat: async () => {
      await store.setPath("chat");
      await store.recordFirstLog("chat");
    },
  };
}
