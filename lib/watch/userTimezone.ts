/**
 * The timezone a new source starts in: the device's, else Settings'. The device comes first
 * because settings.timezone starts as America/New_York for every account, so for anyone who
 * hasn't changed it, it says where the owner lives rather than where the user does.
 */
export function userTimezone(settings: string | null | undefined, device = deviceTimezone()): string {
  return device || settings || "UTC";
}

function deviceTimezone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}
