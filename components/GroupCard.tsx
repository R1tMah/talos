"use client";

import type { ReactNode } from "react";
import { StatCard } from "@/components/StatCard";
import type { GroupCardData } from "@/lib/GroupCardData";
import { groupCardFace } from "@/lib/groupCardFace";
import { rowValue } from "@/lib/homeCards";
import type { TrackerGroup } from "@/lib/trackerGroup";

/**
 * A group's Home card: stats from its members (lib/groupCardFace.ts), one its big number, the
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
  const { head, rows } = groupCardFace(members, group.rows, data);
  // "Saved meals: Saved meals" says it once.
  const named = (card: string, label: string) => (title(card).toLowerCase() === label.toLowerCase() ? title(card) : `${title(card)}: ${label}`);
  // The big number says what it counts and, when that isn't the tracker's own name, whose it is.
  const headUnit = head && [head.row.unit, named(head.card, head.row.label).toLowerCase() === head.row.label.toLowerCase() ? head.row.label.toLowerCase() : `${head.row.label.toLowerCase()} · ${title(head.card)}`].filter(Boolean).join(" ");
  // Nothing to count: the card says what's inside, which is what a tap opens.
  const shownRows = head
    ? rows.map(({ card, row }) => ({ label: named(card, row.label), value: rowValue(row), example: row.example }))
    : (members.length > 4 ? [...members.slice(0, 3).map(title), `+${members.length - 3} more`] : members.map(title)).map((label) => ({ label, value: "" }));
  return (
    <StatCard
      title={cardTitle}
      icon={icon}
      href={`/tabs/group/${group.id}?tab=${encodeURIComponent(members[0])}`}
      value={head?.row.value}
      unit={headUnit || undefined}
      rows={shownRows}
      compact={compact}
      example={head?.row.example ? true : rows.some((s) => s.row.example) ? "some" : undefined}
    />
  );
}
