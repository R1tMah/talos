import type { LabelReading } from "./labelReading";

/** What /api/nutrition/label answers. Anything but "read" means nothing to confirm. */
export type LabelResult =
  | { status: "read"; reading: LabelReading }
  /** The photo isn't a nutrition label, or the model couldn't read one. */
  | { status: "unreadable" }
  | { status: "error"; message: string };
