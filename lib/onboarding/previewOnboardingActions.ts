import type { DeviceState } from "@/lib/push/deviceState";
import type { Season } from "@/lib/seasonsData";
import type { OnboardingActions } from "./OnboardingActions";
import type { OnboardingStore } from "./types";

/**
 * The owner's preview: every action is faked on `store` (in memory), none touches the database,
 * settings, push or email. Its seasons start empty, so the owner's own are never shown or edited. `readDevice` is the one read allowed through, so the notifications
 * screen shows what this device would really see until the fake "Allow" turns them on.
 */
export function previewOnboardingActions(store: OnboardingStore, readDevice: () => Promise<DeviceState>): OnboardingActions {
  let pushOn = false;
  let seasons: Season[] = [];
  const edit = async (id: string, change: Partial<Season>) => {
    if (!seasons.some((x) => x.id === id)) return { status: "not_found" as const };
    seasons = seasons.map((x) => (x.id === id ? { ...x, ...change } : x));
    return { status: "saved" as const, id };
  };
  return {
    preview: true,
    store,
    saveDashboard: async (dash) => {
      dash.cancel();
      return true;
    },
    loadSeasons: async () => seasons,
    seasons: {
      add: async (name, plan, startsOn, endsOn) => {
        const id = `preview-${seasons.length + 1}`;
        seasons = [{ id, position: seasons.length + 1, name, plan, startsOn, endsOn, notes: [] }, ...seasons];
        return { status: "saved", id };
      },
      update: (id, name, plan) => edit(id, { name, plan }),
      setDates: (id, startsOn, endsOn) => edit(id, { startsOn, endsOn }),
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
