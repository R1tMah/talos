// No "use client": pure, so it's unit tested.

import type { LoggedWriteSaved } from "../recruiting/parseLoggedWrite";

/**
 * Two saved writes made for one tap (schedule, then its reminder) as one, so a single Undo
 * reverts both, newest first: the actions in the order written, named by the last one.
 */
export function mergeLoggedWrites(a: LoggedWriteSaved, b: LoggedWriteSaved): LoggedWriteSaved {
  return {
    status: "saved",
    row: b.row ?? a.row,
    out: { ...a.out, ...b.out },
    actionId: b.actionId ?? a.actionId,
    actionIds: [...a.actionIds, ...b.actionIds],
  };
}
