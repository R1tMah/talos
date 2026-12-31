import { fmtFullDay, logicalToday } from "@/lib/date";
import type { SeasonRecapActions } from "./SeasonRecapActions";

/**
 * The owner's simulation: nothing is written and nothing navigates. Each choice ends in `leave`,
 * which says, through `say`, everything it would have done for real.
 */
export function previewRecapActions(say: (text: string) => void): SeasonRecapActions {
  let first = "";
  return {
    preview: true,
    markSeen: async () => {},
    saveReview: async (season, text) => {
      first = text.trim() ? `Would save your review as ${fmtFullDay(logicalToday())}'s "Review" update on ${season.name}.` : "An empty review saves nothing.";
      return true;
    },
    extend: async (season, endsOn) => {
      const future = endsOn >= logicalToday();
      first = `Would move ${season.name}'s end to ${fmtFullDay(endsOn)}${future ? ", so it's no longer ended: the recap and the email come again once that day has passed" : ""}.`;
      return "saved";
    },
    leave: (_path, what) => {
      say(`${first ? `${first} ` : ""}Would mark the recap seen, so it doesn't open again on its own, and ${what}. Nothing was saved.`);
      first = "";
    },
  };
}
