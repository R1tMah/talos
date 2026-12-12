/**
 * The goals back out of a plan that goalsPlan wrote: each "- " line starts one, and the
 * indented lines under it are its later lines. A line written some other way (the plan was
 * edited in Long Term) joins the goal above it, or starts one if there's none yet.
 */
export function planGoals(plan: string): string[] {
  const goals: string[] = [];
  for (const line of plan.split("\n")) {
    if (!line.trim()) continue;
    if (line.startsWith("- ") || goals.length === 0) goals.push(line.replace(/^- /, "").trim());
    else goals[goals.length - 1] += `\n${line.trim()}`;
  }
  return goals;
}
