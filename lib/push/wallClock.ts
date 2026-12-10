/**
 * The wall clock in an IANA timezone, as milliseconds of a UTC date with the same fields:
 * 18:00 in Boston becomes 18:00 UTC that day. Day and time arithmetic on it is plain
 * arithmetic, and toISOString() reads back the local date and time.
 */
export function wallClock(timeZone: string, now: Date): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(now).map((x) => [x.type, x.value]),
  );
  return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute));
}
