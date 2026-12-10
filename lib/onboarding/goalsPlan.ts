/**
 * A season's goals as its plan text, one "- " line each. Seasons have no goals column yet, so
 * the goals live in the plan, which Long Term already shows and edits.
 */
export function goalsPlan(goals: string[]): string {
  return goals
    .map((g) => g.trim())
    .filter(Boolean)
    .map((g) => `- ${g}`)
    .join("\n");
}
