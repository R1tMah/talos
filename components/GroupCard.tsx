"use client";

import type { ReactNode } from "react";
import { StatCard } from "@/components/StatCard";
import type { GroupCardData } from "@/lib/GroupCardData";
import { groupCardFace } from "@/lib/groupCardFace";
import { groupHeadUnit } from "@/lib/groupHeadUnit";
import { rowValue } from "@/lib/homeCards";
import { isRecruitingGroup } from "@/lib/recruiting/overview/isRecruitingGroup";
import { RECRUITING_OVERVIEW } from "@/lib/recruiting/overview/RECRUITING_OVERVIEW";
import type { TrackerGroup } from "@/lib/trackerGroup";

/**
 * A group's Home card: stats from its members (lib/groupCardFace.ts), one its big number, the
 * rest its rows. Home renders it, and so does the group sheet's preview, so they match. Null when
 * every member is archived. `title` and `icon` are props, as on every Home card, because the
 * dashboard's edit mode reads them off the card. `unit` is what the group's unit was renamed to:
 * it stands in for the built-in one, whatever the number, and only while there is a number.
 */
export function GroupCard({ group, data, title: cardTitle, icon, compact, unit }: {
  group: Pick<TrackerGroup, "id" | "memberIds" | "rows">;
  data: GroupCardData;
  title: string;
  icon: ReactNode;
  compact?: boolean;
  unit?: string;
}) {
  const members = group.memberIds.filter((id) => data.titleOf(id) !== undefined);
  if (!members.length) return null;
  const title = (card: string) => data.titleOf(card) ?? card;
  const { head, rows } = groupCardFace(members, group.rows, data);
  const headUnit = head && (unit || groupHeadUnit(head.row));
  // One selected stat can expand into multiple rows.

  const statOccurrences = new Map<string, number>();
  const visibleMembers = members.length > 4 ? members.slice(0, 3) : members;
  // Nothing to count: the card says what's inside, which is what a tap opens.
  const shownRows = head
    ? rows.map(({ card, row }) => {
        const stat = JSON.stringify([card, row.key]);
        const occurrence = statOccurrences.get(stat) ?? 0;
        statOccurrences.set(stat, occurrence + 1);
        return { id: `${stat}:${occurrence}`, label: row.label, value: rowValue(row), example: row.example };
      })
    : [
        ...visibleMembers.map((card) => ({ id: `member:${card}`, label: title(card), value: "" })),
        ...(members.length > 4 ? [{ id: "more", label: `+${members.length - 3} more`, value: "" }] : []),
      ];
  return (
    <StatCard
      title={cardTitle}
      icon={icon}
      href={`/tabs/group/${group.id}?tab=${encodeURIComponent(isRecruitingGroup(members) ? RECRUITING_OVERVIEW : members[0])}`}
      value={head?.row.value}
      unit={headUnit || undefined}
      rows={shownRows}
      compact={compact}
      example={head?.row.example ? true : rows.some((s) => s.row.example) ? "some" : undefined}
    />
  );
}
