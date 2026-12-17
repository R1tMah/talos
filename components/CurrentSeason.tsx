import Link from "next/link";
import { seasonRange } from "@/lib/seasons";

export function CurrentSeason({ season }: {
  season: { name: string; starts_on: string | null; ends_on: string | null } | null;
}) {
  const dates = season && seasonRange(season.starts_on, season.ends_on);
  return (
    <Link
      prefetch={false}
      href="/tabs/long-term"
      className="card season-banner"
      style={{ paddingBlock: "var(--s-3)", gap: "var(--s-1)", overflowWrap: "anywhere" }}
    >
      <div className="current-season-heading">
        <h2>{season?.name ?? "Seasons"}</h2>
        {season && <span className="label">Current season</span>}
      </div>
      {dates && <span className="season-banner-sub">{dates}</span>}
    </Link>
  );
}
