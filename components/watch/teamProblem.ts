const TEAM_CODE = /^[a-z0-9]{2,6}$/i;

/** What's missing or wrong in a Team source's settings, or null when it can be saved. */
export function teamProblem(v: { title: string; league: string; team: string; every: string }): string | null {
  const minutes = Number(v.every);
  if (!v.title.trim()) return "Name is required.";
  if (!v.league) return "Pick a league.";
  if (!TEAM_CODE.test(v.team.trim())) return "Team is ESPN's short code, like por.";
  if (!Number.isInteger(minutes) || minutes < 15 || minutes > 1440) return "Refresh every 15 to 1440 minutes.";
  return null;
}
