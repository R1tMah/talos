// No "use client": pure, so it's unit tested.

/** "45 min", "2 h", "2 h 15 min". */
export function fmtMinutes(total: number) {
  const h = Math.floor(total / 60), m = total % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}
