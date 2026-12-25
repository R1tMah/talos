// No "use client": pure, so it's unit tested.

import { eventStatusWord } from "./eventStatusWord";
import type { InterviewEvent } from "./InterviewEvent";

/**
 * What a list row's pill says: the status word, except that a held event shows its outcome
 * ("Advanced", "Rejected") when the user wrote one, as the list always did. A canceled or
 * unmarked event always says so, whatever outcome text it carries.
 */
export function eventPillText(e: Pick<InterviewEvent, "status" | "outcome">, upcoming: boolean): string {
  const word = eventStatusWord(e.status, upcoming);
  return e.status === "completed" && e.outcome?.trim() ? e.outcome : word;
}
