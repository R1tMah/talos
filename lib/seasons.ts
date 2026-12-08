// Long Term: the arithmetic the screen, the exports and the connector share for a season's
// optional dates. Pure: no React, no Supabase. Dates are YYYY-MM-DD strings.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** "May 9", with ", 2027" when `year`. */
function day(iso: string, year: boolean) {
  const d = `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
  return year ? `${d}, ${iso.slice(0, 4)}` : d;
}

/**
 * A season's dates as one line, or null with none:
 * "Jan 12 – May 9, 2027", "Dec 16, 2026 – Jan 10, 2027", "From Jan 12, 2027", "Until May 9, 2027".
 */
export function seasonRange(startsOn: string | null, endsOn: string | null): string | null {
  if (startsOn && endsOn) {
    const sameYear = startsOn.slice(0, 4) === endsOn.slice(0, 4);
    return `${day(startsOn, !sameYear)} – ${day(endsOn, true)}`;
  }
  if (startsOn) return `From ${day(startsOn, true)}`;
  if (endsOn) return `Until ${day(endsOn, true)}`;
  return null;
}

/** An optional date field from a form: "" is no date; anything else must be YYYY-MM-DD. */
export const dateOrNull = (v: unknown): string | null => (typeof v === "string" && ISO.test(v) ? v : null);

/** Why a season's name and dates can't be saved, or null if they can. */
export function seasonProblem(v: { name?: unknown; starts?: unknown; ends?: unknown }, needName = true): string | null {
  if (needName && (typeof v.name !== "string" || !v.name.trim())) return "Give the season a name.";
  for (const [k, label] of [["starts", "Start"], ["ends", "End"]] as const) {
    const raw = v[k];
    if (typeof raw === "string" && raw !== "" && !ISO.test(raw)) return `${label} isn't a date.`;
  }
  const s = dateOrNull(v.starts), e = dateOrNull(v.ends);
  if (s && e && e < s) return "The end can't be before the start.";
  return null;
}

/**
 * The days a season covers, for an overview: its saved dates, and where one is missing, its
 * first or last dated update. Null ends when there's nothing to go on.
 */
export function seasonSpan(season: { startsOn: string | null; endsOn: string | null }, noteDates: string[]): { start: string | null; end: string | null } {
  const dated = [...noteDates].sort();
  return { start: season.startsOn ?? dated[0] ?? null, end: season.endsOn ?? dated.at(-1) ?? null };
}
