import type { LeavePlan } from "../types";
import { wallClock } from "./wallClock";

/** "Leave 8:40 AM tomorrow · at Boston University Central by 8:45 AM" (the stop part only with a walk). */
export function leaveHeadline(p: Pick<LeavePlan, "leaveAt" | "tomorrow" | "walk" | "atStop" | "board">): string {
  const leave = `Leave ${wallClock(p.leaveAt)}${p.tomorrow ? " tomorrow" : ""}`;
  return p.walk > 0 ? `${leave} · at ${p.board} by ${wallClock(p.atStop)}` : leave;
}
