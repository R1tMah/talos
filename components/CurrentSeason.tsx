import Link from "next/link";
import { IconCalendar, IconChevron } from "@/components/Icons";
import { seasonRange } from "@/lib/seasons";

export function CurrentSeason({ season, hasPast }: {
  season: { name: string; plan: string; starts_on: string | null; ends_on: string | null } | null;
  hasPast: boolean;
}) {
  const dates = season && seasonRange(season.starts_on, season.ends_on);
  return (
    <Link href="/tabs/long-term" className="card season-banner" style={{ overflowWrap: "anywhere" }}>
      <span style={{ display: "flex", alignItems: "center", gap: "var(--s-2)" }}>
        <IconCalendar size={18} />
        {season ? "Current season" : "Seasons"}
        <span style={{ marginLeft: "auto" }}><IconChevron /></span>
      </span>
      {season && (
        <div>
          <h2 style={{ fontSize: "var(--t-xl)" }}>{season.name}</h2>
          {dates && <span className="season-banner-sub">{dates}</span>}
        </div>
      )}
      {season?.plan && (
        <p style={{ whiteSpace: "pre-wrap", display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 3, overflow: "hidden" }}>
          {season.plan}
        </p>
      )}
      <span className="season-banner-sub" style={{ fontWeight: 650 }}>
        {hasPast ? "View plan, dated updates and past seasons" : "View plan and dated updates"}
      </span>
    </Link>
  );
}
