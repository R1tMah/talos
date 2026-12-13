import { detectDevice, type DeviceInfo } from "./detectDevice";
import type { DeviceKind } from "./types";

/**
 * The hardware, installed or not: "computer" only for what detectDevice calls desktop. An iPad
 * or Android tablet counts as a phone: it takes the Home Screen and notifications, and can't
 * run the Chrome extension.
 *
 * Callers pass `navigator`, whose fields are getters on its prototype: a spread copies none of
 * them, so each is read by name.
 */
export function deviceKind(d: Omit<DeviceInfo, "standalone">): DeviceKind {
  return detectDevice({ userAgent: d.userAgent, platform: d.platform, maxTouchPoints: d.maxTouchPoints, standalone: false }) === "desktop" ? "computer" : "phone";
}
