/** A team as the Team picker lists it. `code` is what TeamConfig.team stores. */
export interface TeamOption { code: string; name: string }

interface EspnTeams {
  sports?: { leagues?: { teams?: { team: { id: string; abbreviation?: string; displayName: string; isActive?: boolean } }[] }[] }[];
}

/**
 * A league's teams from ESPN's /teams list, by name. The code is the lowercase abbreviation,
 * which the rest of Watch (and every existing source) uses; where two teams share one, as
 * some college teams do, it's ESPN's numeric id instead, which its team endpoints also take.
 */
export function teamList(json: EspnTeams): TeamOption[] {
  const teams = (json.sports?.[0]?.leagues?.[0]?.teams ?? []).map((t) => t.team).filter((t) => t.isActive !== false);
  const count = new Map<string, number>();
  for (const t of teams) {
    const a = (t.abbreviation ?? "").toLowerCase();
    count.set(a, (count.get(a) ?? 0) + 1);
  }
  return teams
    .map((t) => {
      const a = (t.abbreviation ?? "").toLowerCase();
      return { code: a && count.get(a) === 1 ? a : t.id, name: t.displayName };
    })
    .sort((x, y) => x.name.localeCompare(y.name));
}
