/**
 * A season's opening note and goals as its plan text, which Long Term already shows and edits
 * (seasons have no goals column). The note comes first, as typed, then an empty line, then one
 * "- " line per goal with its later lines indented two spaces under it. A blank line inside a
 * goal is written as two spaces, never empty: the last empty line in a plan is what separates
 * the note from the goals, so planGoals can tell a note that ends in a "- " list from the goals.
 * Each text is kept exactly except for whitespace around it; empty goals are dropped.
 */
export function goalsPlan(goals: string[], opening = ""): string {
  const block = goals
    .map((g) => g.trim())
    .filter(Boolean)
    .map((g) => g.split("\n").map((line, i) => (i === 0 ? `- ${line}` : `  ${line}`)).join("\n"))
    .join("\n");
  return [opening.trim(), block].filter(Boolean).join("\n\n");
}
