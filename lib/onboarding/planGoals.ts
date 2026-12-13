/**
 * The opening note and goals back out of a plan that goalsPlan wrote, exactly. The goals are
 * the lines after the plan's last empty line, if every one of them is a "- " line or indented
 * under one; the note is everything above. Plans goalsPlan wrote before there was a note have
 * no empty line, so they come back as goals with no note. A plan written any other way (by
 * hand, in Long Term) comes back whole as the note, so nothing in it is lost.
 */
export function planGoals(plan: string): { opening: string; goals: string[] } {
  const lines = plan.replace(/\s+$/, "").split("\n");
  const start = lines.lastIndexOf("") + 1;
  const tail = lines.slice(start);
  const isGoals = tail[0]?.startsWith("- ") && tail.every((l) => l.startsWith("- ") || l.startsWith("  "));
  if (!isGoals) return { opening: plan.trim(), goals: [] };
  const goals: string[] = [];
  for (const line of tail) {
    if (line.startsWith("- ")) goals.push(line.slice(2));
    else goals[goals.length - 1] += `\n${line.slice(2)}`;
  }
  return { opening: lines.slice(0, start).join("\n").trim(), goals: goals.map((g) => g.trim()).filter(Boolean) };
}
