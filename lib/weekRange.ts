import { fmtDay } from "./date";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Aug 24–30" or "Sep 28–Oct 4". */
export function weekRange(start: string, end: string) {
  const [, sm] = start.split("-").map(Number);
  const [, em, ed] = end.split("-").map(Number);
  return sm === em ? `${fmtDay(start)}–${ed}` : `${fmtDay(start)}–${MONTHS[em - 1]} ${ed}`;
}
