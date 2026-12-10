export type DeviceState = "install" | "unsupported" | "blocked" | "on" | "off";

/**
 * What Settings > Notifications says about this device. On an iPhone or iPad, Web Push
 * only exists in the app opened from the Home Screen, so Safari is told to add it first.
 */
export function deviceState(d: {
  ios: boolean;
  standalone: boolean;
  supported: boolean; // service workers, PushManager and Notification all exist
  permission: NotificationPermission | null;
  subscribed: boolean;
}): DeviceState {
  if (d.ios && !d.standalone) return "install";
  if (!d.supported) return "unsupported";
  if (d.permission === "denied") return "blocked";
  return d.subscribed && d.permission === "granted" ? "on" : "off";
}
