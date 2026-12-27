import { addDays, fmtDay, fmtDow } from "../date";

/** When the next copy joins the banner: "Shows up today", "Shows up tomorrow", "Next: Tue, Dec 29", with the year when it isn't this one. */
export function nextShowsText(next: string, today: string): string {
  if (next === today) return "Shows up today";
  if (next === addDays(today, 1)) return "Shows up tomorrow";
  const year = next.slice(0, 4) !== today.slice(0, 4) ? `, ${next.slice(0, 4)}` : "";
  return `Next: ${fmtDow(next)}, ${fmtDay(next)}${year}`;
}
