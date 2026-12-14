import type { Device } from "./detectDevice";

/**
 * Show the Add to Home Screen instructions before signup when signed out in a phone browser
 * (so people sign in once inside the installed app), or on an explicit ?invite link when not
 * installed. Skip for OAuth returns (?code / ?error) and connector OAuth consent
 * (/api/oauth/...), which must finish in the browser.
 */
export function showInstallScreen({
  device,
  invite,
  hasOAuthReturn,
  next,
}: {
  device: Device;
  invite: boolean;
  hasOAuthReturn: boolean;
  next: string;
}): boolean {
  if (device === "installed" || hasOAuthReturn || next.startsWith("/api/oauth/")) return false;
  return invite || device !== "desktop";
}
