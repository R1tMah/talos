// No "use client": pure, so it's unit tested.

import { fmtFullDay } from "../date";

/** "Last contact Dec 3, 2026", or "No conversations logged" when there are none. */
export const lastContactText = (on: string | null) => (on ? `Last contact ${fmtFullDay(on)}` : "No conversations logged");
