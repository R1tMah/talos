// No "use client": pure, so it's unit tested.

/**
 * The zone picker's list: the user's zone first, then the device's when it differs, then every
 * IANA zone the runtime knows (plus UTC, which some runtimes leave out), each once. A zone
 * Postgres doesn't know is refused by the write function with its own message.
 */
export function timeZoneChoices(userZone: string | null, deviceZone: string | null | undefined, all: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const z of [userZone, deviceZone, ...all, "UTC"]) {
    if (z && !seen.has(z)) {
      seen.add(z);
      out.push(z);
    }
  }
  return out;
}
