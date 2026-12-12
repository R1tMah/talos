import type { DeviceState } from "@/lib/push/deviceState";

/**
 * What the notifications step shows for this device's push state:
 * - loading: still reading it;
 * - allow: an Allow button, which asks for permission from the tap;
 * - hour: notifications are on here, so the nudge hour;
 * - blocked / install / unsupported: they can't work yet, so how to fix it, and no hour.
 */
export type NotificationsView = "loading" | "allow" | "hour" | "blocked" | "install" | "unsupported";

export function notificationsView(device: DeviceState | null): NotificationsView {
  switch (device) {
    case null:
      return "loading";
    case "off":
      return "allow";
    case "on":
      return "hour";
    default:
      return device;
  }
}
