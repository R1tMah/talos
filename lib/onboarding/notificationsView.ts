import type { DeviceState } from "@/lib/push/deviceState";

/**
 * What the notifications step shows for this device's push state:
 * - loading: still reading it;
 * - choose: the "Notifications on?" radio buttons and, when Yes, the nudge hour;
 * - blocked / install / unsupported: they can't work yet, so how to fix it, and no hour.
 */
export type NotificationsView = "loading" | "choose" | "blocked" | "install" | "unsupported";

export function notificationsView(device: DeviceState | null): NotificationsView {
  switch (device) {
    case null:
      return "loading";
    case "off":
    case "on":
      return "choose";
    default:
      return device;
  }
}
