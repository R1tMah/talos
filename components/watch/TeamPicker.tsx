"use client";

// The Team source's team: a league's teams from ESPN (/api/watch/teams), searched by name.
// Once one is picked it shows alone, with Change to pick again.

import { useEffect, useState } from "react";
import { filterTeams } from "@/lib/watch/filterTeams";
import type { TeamOption } from "@/lib/watch/teamList";
import { LEAGUES } from "./SourceForm";

/** A big league (college football has hundreds of teams) lists this many until the search narrows it. */
const SHOWN = 40;

/** The league's teams: null while loading, "failed" if ESPN didn't answer. */
function useTeams(league: string) {
  const [teams, setTeams] = useState<TeamOption[] | null | "failed">(null);
  useEffect(() => {
    setTeams(null);
    if (!league) return;
    let live = true;
    fetch(`/api/watch/teams?${new URLSearchParams({ sport: LEAGUES[league], league })}`)
      .then(async (res) => (res.ok ? ((await res.json()) as { teams: TeamOption[] }).teams : "failed" as const))
      .catch(() => "failed" as const)
      .then((t) => live && setTeams(t));
    return () => {
      live = false;
    };
  }, [league]);
  return teams;
}

export function TeamPicker({ league, value, onPick }: {
  league: string;
  /** The picked team; its name may be missing on a source from before the picker. */
  value: { code: string; name?: string } | null;
  onPick: (t: TeamOption | null) => void;
}) {
  const teams = useTeams(league);
  const [q, setQ] = useState("");

  if (!league) return <p className="faint" style={{ margin: 0 }}>Pick a league to see its teams.</p>;
  if (value) {
    const name = value.name ?? (Array.isArray(teams) ? teams.find((t) => t.code === value.code)?.name : undefined) ?? value.code.toUpperCase();
    return (
      <div className="card list">
        <div className="row">
          <span className="row-label">{name}</span>
          <button type="button" className="btn btn-sm" onClick={() => onPick(null)}>
            Change
          </button>
        </div>
      </div>
    );
  }
  if (teams === null) return <p className="faint" style={{ margin: 0 }}>Loading teams…</p>;
  if (teams === "failed") return <p className="watch-fallback">Couldn&rsquo;t load that league&rsquo;s teams. Try again.</p>;

  const hits = filterTeams(teams, q);
  return (
    <>
      <input
        className="input"
        type="search"
        placeholder={`Search ${teams.length} teams`}
        aria-label="Search for a team"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        autoComplete="off"
      />
      <div className="card list">
        {hits.slice(0, SHOWN).map((t) => (
          <button key={t.code} type="button" className="row" onClick={() => onPick(t)}>
            <span className="row-label">{t.name}</span>
          </button>
        ))}
        {!hits.length && <p className="faint" style={{ margin: "var(--s-3)" }}>No team matches that.</p>}
      </div>
      {hits.length > SHOWN && <p className="faint" style={{ margin: 0 }}>Showing {SHOWN} of {hits.length}. Type to narrow.</p>}
    </>
  );
}
