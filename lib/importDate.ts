/**
 * A date cell as a calendar date (YYYY-MM-DD), or null if it isn't one. Only two forms, read
 * by pattern rather than by Date's guessing: ISO 2026-03-07 and US 3/7/2026. Two-digit years,
 * day-first dates and anything else are refused rather than guessed, and so is a day the month
 * doesn't have. No time zone is involved: the parts are the date.
 */
export function importDate(raw: string): string | null {
  const s = raw.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  const [y, m, d] = iso ? [+iso[1], +iso[2], +iso[3]] : us ? [+us[3], +us[1], +us[2]] : [0, 0, 0];
  // A year outside this is a typo, not a job hunt.
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1) return null;
  // Day 0 of the next month is this month's last day; UTC so no clock change shifts it.
  if (d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
