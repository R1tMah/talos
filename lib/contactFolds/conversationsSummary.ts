// No "use client": pure, so it's unit tested.

import { fmtDay } from "../date";

/** The Conversations fold's closed row: "3 logged · last Dec 10", or "None logged". */
export function conversationsSummary(interactions: readonly { occurredOn: string }[]) {
  if (!interactions.length) return "None logged";
  const last = interactions.reduce((a, i) => (i.occurredOn > a ? i.occurredOn : a), interactions[0].occurredOn);
  return `${interactions.length} logged · last ${fmtDay(last)}`;
}
