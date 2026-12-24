// No "use client": pure, so it's unit tested.

/** An instant's wall clock in an IANA zone: its date, "HH:MM" and short zone name. The zone's own rules, so DST is right. */
export function zonedParts(instant: string, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "short",
    }).formatToParts(new Date(instant)).map((p) => [p.type, p.value]),
  );
  // en-US names a zero offset "GMT+0" (London in winter); GMT is what people write.
  const zone = parts.timeZoneName === "GMT+0" ? "GMT" : (parts.timeZoneName as string);
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}`, zone };
}
