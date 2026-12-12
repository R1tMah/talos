/**
 * A season's goals as its plan text, one "- " line each. Seasons have no goals column yet, so
 * the goals live in the plan, which Long Term already shows and edits. A goal's later lines
 * are indented under its "- " line, so they read as part of it.
 */
export function goalsPlan(goals: string[]): string {
  return goals
    .map((g) => g.split("\n").map((line) => line.trim()).filter(Boolean))
    .filter((lines) => lines.length > 0)
    .map(([first, ...rest]) => [`- ${first}`, ...rest.map((line) => `  ${line}`)].join("\n"))
    .join("\n");
}
