import type { DeviceKind } from "./types";

/**
 * The first screen of setup, on the first device: remembers which kind of device it was (for the
 * other-device checklist) and saves this device's timezone. settings.timezone starts as
 * America/New_York for every account, so without this a new user's day, nudges, weekly email and
 * Claude limits would all run on New York time. Both are best effort; Settings can fix either.
 */
export async function recordStart(
  kind: DeviceKind,
  deps: { setStartedOn: (kind: DeviceKind) => Promise<void>; setTimezone: (tz: string) => Promise<unknown>; timezone: string | undefined },
): Promise<void> {
  await Promise.all([deps.setStartedOn(kind).catch(() => {}), deps.timezone ? deps.setTimezone(deps.timezone).catch(() => {}) : null]);
}
