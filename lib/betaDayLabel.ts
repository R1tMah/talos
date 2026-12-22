import { addDays, fmtDay } from "./date";

/** "Today", "Yesterday" or "Dec 20"; an approximate day reads "~Dec 16". */
export function betaDayLabel(date: string, today: string, approx = false) {
  if (approx) return `~${fmtDay(date)}`;
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  return fmtDay(date);
}
