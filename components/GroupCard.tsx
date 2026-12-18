"use client";

import type { ReactNode } from "react";
import { StatCard } from "@/components/StatCard";
import type { GroupCardData } from "@/lib/GroupCardData";
import { groupStats } from "@/lib/groupStats";
import { rowValue } from "@/lib/homeCards";
import type { TrackerGroup } from "@/lib/trackerGroup";

/**
 * A group's Home card: stats from its members (lib/groupStats.ts), the first its big number, the
 * rest its rows. Home renders it, and so does the group sheet's preview, so they match. Null when
 * every member is archived. `title` and `icon` are props, as on every Home card, because the
 * dashboard's edit mode reads them off the card.
 */
export function GroupCard({ group, data, title: cardTitle, icon, compact }: {
  group: Pick<TrackerGroup, "id" | "memberIds" | "rows">;
  data: GroupCardData;
  title: string;
  icon: ReactNode;
  compact?: boolean;
}) {
  const members = group.memberIds.filter((id) => data.titleOf(id) !== undefined);
  if (!members.length) return null;
  const title = (card: string) => data.titleOf(card) ?? card;
  const shownStats = groupStats(members, group.rows, data.ownKeys).stats
    .flatMap(({ card, key }) => data.rowsOf(card).filter((r) => r.key === key).map((row) => ({ card, row })));
  // A card that only opens a screen has no number to lead with.
  const head = shownStats[0]?.row.key === "about" ? null : shownStats[0]?.row;
  const rows = head ? shownStats.slice(1) : shownStats;
  // "Saved meals: Saved meals" says it once.
  const named = (card: string, label: string) => (title(card).toLowerCase() === label.toLowerCase() ? title(card) : `${title(card)}: ${label}`);
  // The big number says what it counts and, when that isn't the tracker's own name, whose it is.
  const headUnit = head && [head.unit, named(shownStats[0].card, head.label).toLowerCase() === head.label.toLowerCase() ? head.label.toLowerCase() : `${head.label.toLowerCase()} · ${title(shownStats[0].card)}`].filter(Boolean).join(" ");
  return (
    <StatCard
      title={cardTitle}
      icon={icon}
      href={`/tabs/group/${group.id}?tab=${encodeURIComponent(members[0])}`}
      value={head ? head.value : "Open"}
      unit={headUnit || undefined}
      rows={rows.map(({ card, row }) => ({ label: named(card, row.label), value: rowValue(row), example: row.example }))}
      compact={compact}
      example={head?.example ? true : shownStats.some((s) => s.row.example) ? "some" : undefined}
    />
  );
}
