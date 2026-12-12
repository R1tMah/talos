/**
 * How to unblock notifications for Talos, for the device and browser in `userAgent`. Only an
 * iPhone opened from the Home Screen can be blocked on iOS (Safari there has no push at all),
 * so iOS means the Settings app.
 */
export function unblockSteps(d: { userAgent: string; platform: string; maxTouchPoints: number }): string[] {
  const ua = d.userAgent;
  if (/iPad|iPhone|iPod/.test(ua) || (d.platform === "MacIntel" && d.maxTouchPoints > 1)) {
    return ["Open the Settings app.", "Tap Notifications, then Talos.", "Turn on Allow Notifications, then come back here."];
  }
  if (/Android/.test(ua)) {
    return [
      "In Chrome, tap ⋮, then Settings → Site settings → Notifications.",
      "Find this site under Blocked and set it to Allow.",
      "Come back here and tap Check again.",
    ];
  }
  if (/Firefox\//.test(ua)) {
    return ["Click the permissions icon left of the address.", "Clear Blocked next to Send Notifications.", "Come back here and click Check again."];
  }
  if (/Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\//.test(ua)) {
    return ["Safari → Settings → Websites → Notifications.", "Set this site to Allow.", "Come back here and click Check again."];
  }
  return ["Click the site settings icon left of the address.", "Set Notifications to Allow.", "Come back here and click Check again."];
}
