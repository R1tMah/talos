import Link from "next/link";
import { seasonRange } from "@/lib/seasons";

/**
 * The season card atop Home. `example` is onboarding's stand-in for a user with no season yet:
 * tagged "Example", and not a link, since nothing behind it is theirs.
 */
export function CurrentSeason({ season, example }: {
  season: { name: string; starts_on: string | null; ends_on: string | null } | null;
  example?: boolean;
}) {
  const dates = season && seasonRange(season.starts_on, season.ends_on);
  const style = { paddingBlock: "var(--s-3)", gap: "var(--s-1)", overflowWrap: "anywhere" } as const;
  const body = (
    <>
      <div className="current-season-heading">
        <h2>{season?.name ?? "Seasons"}</h2>
        {example ? (
          <span className="stat-example-tag">
            Example<span className="visually-hidden">: a made-up season, not yours</span>
          </span>
        ) : season && <span className="label">Current season</span>}
      </div>
      {dates && <span className="season-banner-sub">{dates}</span>}
    </>
  );
  return example ? (
    <section className="card season-banner example" style={style} aria-label="Example season">{body}</section>
  ) : (
    <Link prefetch={false} href="/tabs/long-term" className="card season-banner" style={style}>{body}</Link>
  );
}
