import type { Season } from "@/lib/seasonsData";

/**
 * What the recap's choices do. The real ones write and navigate (realRecapActions); the owner's
 * simulation (previewRecapActions) writes nothing and says what would have happened instead.
 */
export interface SeasonRecapActions {
  preview: boolean;
  /** Records that this season's recap was seen for its current end date, so it doesn't open on its own again. */
  markSeen: (season: Season) => Promise<void>;
  /** Saves `text` as today's "Review" update. False when it couldn't be saved. */
  saveReview: (season: Season, text: string) => Promise<boolean>;
  /** Moves the season's end date. */
  extend: (season: Season, endsOn: string) => Promise<"saved" | "invalid" | "failed">;
  /** Leaves the recap for `path`; `what` says where, for the simulation. */
  leave: (path: string, what: string) => void;
}
