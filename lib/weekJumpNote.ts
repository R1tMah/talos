import { addDays, fmtDay } from "./date";
import { weekRange } from "./weekRange";

/** What to announce after a jump: nothing when the asked week was shown, else where it went instead. */
export function weekJumpNote(asked: string, shown: string): string {
  if (asked === shown) return "";
  return `No weigh-ins the week of ${fmtDay(asked)}. Showing ${weekRange(shown, addDays(shown, 6))}.`;
}
