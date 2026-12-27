"use client";

import { useParams } from "next/navigation";
import { StatCard } from "@/components/StatCard";
import { StatsPicker } from "@/components/StatsPicker";
import { ScreenHeader } from "@/components/ui";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { inheritLegacyPicks, shownRows } from "@/lib/homeCards";
import { cardRowsOffered } from "@/lib/prep/cardRowsOffered";
import { useHomeCards } from "@/lib/homeCardsData";
import { useIsOwner } from "@/lib/useIsOwner";
import { visibleHomeCards } from "@/lib/visibleHomeCards";

/**
 * Settings > Dashboard cards > one card: which rows it shows under its big number and in what
 * order (components/StatsPicker.tsx), with a preview of the card. Saves on every change.
 */
export default function HomeCardPage() {
  const { card } = useParams<{ card: string }>();
  const owner = useIsOwner();
  const def = visibleHomeCards(owner).find((c) => c.key === card);
  const { config: saved, failed, save } = useHomeCards();
  const { archived } = useArchivedTabs();
  const config = inheritLegacyPicks(saved);

  if (!def) {
    return (
      <main className="screen">
        <ScreenHeader title="Dashboard cards" back="/settings/cards" />
        <p className="muted">There&rsquo;s no card called that.</p>
      </main>
    );
  }

  const stats = cardRowsOffered(def.key, archived, owner);
  const on = [...shownRows(def.key, config)].filter((k) => stats.some((r) => r.key === k));
  const picked = config?.[def.key];

  return (
    <main className="screen">
      <ScreenHeader title={def.title} back="/settings/cards" />

      <span className="label group-title">Preview</span>
      <div className="grid-2">
        <StatCard
          title={def.title}
          value="–"
          rows={on.flatMap((k) => stats.filter((r) => r.key === k)).map((r) => ({ label: r.label, value: "" }))}
        />
      </div>

      <span className="label group-title">Rows</span>
      <div className="card pad">
        <StatsPicker
          options={[{ card: def.key, title: def.title, stats }]}
          value={picked ? picked.map((key) => ({ card: def.key, key })) : null}
          defaults={stats.filter((r) => r.on).map((r) => ({ card: def.key, key: r.key }))}
          onChange={(next) => void save(def.key, next ? next.map((s) => s.key) : null)}
          disabled={!config} />
      </div>
      <p className="faint" style={{ fontSize: "var(--t-xs)", margin: "calc(-1 * var(--s-2)) var(--s-4) 0" }}>
        Rows from hidden trackers stay off Home even when they&rsquo;re on here.
      </p>

      {failed && <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>Couldn&rsquo;t save that. Try again.</p>}
    </main>
  );
}
