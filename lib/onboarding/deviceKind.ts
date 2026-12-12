import { detectDevice, type DeviceInfo } from "./detectDevice";
import type { DeviceKind } from "./types";

/**
 * The hardware, installed or not: "computer" only for what detectDevice calls desktop. An iPad
 * or Android tablet counts as a phone: it takes the Home Screen and notifications, and can't
 * run the Chrome extension.
 */
export function deviceKind(d: Omit<DeviceInfo, "standalone">): DeviceKind {
  return detectDevice({ ...d, standalone: false }) === "desktop" ? "computer" : "phone";
}
