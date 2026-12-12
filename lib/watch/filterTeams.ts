import type { TeamOption } from "./teamList";

/** Teams whose name has every word typed, in any order ("blazers", "portland trail"); all of them when nothing's typed. */
export function filterTeams(teams: readonly TeamOption[], q: string): TeamOption[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return teams.filter((t) => {
    const hay = `${t.name} ${t.code}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
