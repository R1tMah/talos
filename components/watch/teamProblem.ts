/** What's missing or wrong in a Team source's settings, or null when it can be saved. */
export function teamProblem(v: { title: string; league: string; team: string; every: string }): string | null {
  const minutes = Number(v.every);
  if (!v.title.trim()) return "Name is required.";
  if (!v.league) return "Pick a league.";
  if (!v.team) return "Pick a team.";
  if (!Number.isInteger(minutes) || minutes < 15 || minutes > 1440) return "Refresh every 15 to 1440 minutes.";
  return null;
}
