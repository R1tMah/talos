/** This device's IANA timezone ("America/Los_Angeles"), or undefined when the browser won't say. */
export function deviceTimezone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}
