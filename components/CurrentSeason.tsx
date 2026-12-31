import Link from "next/link";
import { logicalToday } from "@/lib/date";
import { endedLabel } from "@/lib/seasonEnd/endedLabel";
import { seasonEnded } from "@/lib/seasonEnd/seasonEnded";
import { seasonRange } from "@/lib/seasons";

/**
 * The season card atop Home. Once the current season's end date has passed it says "Ended Dec 20"
 * instead of "Current season": it stays current until the user starts the next one. `example` is onboarding's stand-in for a user with no season yet:
 * tagged "Example", and not a link, since nothing behind it is theirs.
 */
export function CurrentSeason({ season, example }: {
  season: { name: string; starts_on: string | null; ends_on: string | null } | null;
  example?: boolean;
}) {
  const dates = season && seasonRange(season.starts_on, season.ends_on);
  const today = logicalToday();
  // Still the current season once its end date passes, until the user starts the next one.
  const ended = !example && season?.ends_on && seasonEnded(season.ends_on, today) ? endedLabel(season.ends_on, today) : null;
  const style = { paddingBlock: "var(--s-3)", gap: "var(--s-1)", overflowWrap: "anywhere" } as const;
  const body = (
    <>
      <div className="current-season-heading">
        <h2>{season?.name ?? "Seasons"}</h2>
        {example ? (
          <span className="stat-example-tag">
            Example<span className="visually-hidden">: a made-up season, not yours</span>
          </span>
        ) : season && <span className="label">{ended ?? "Current season"}</span>}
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
