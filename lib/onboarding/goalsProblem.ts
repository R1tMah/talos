import { MAX_GOALS } from "./maxGoals";

/** Why the season step's goals can't be saved yet, or null. Empty boxes don't count. */
export function goalsProblem(goals: string[]): string | null {
  const n = goals.filter((g) => g.trim()).length;
  if (n === 0) return "Write at least one goal.";
  if (n > MAX_GOALS) return `${MAX_GOALS} goals at most.`;
  return null;
}
