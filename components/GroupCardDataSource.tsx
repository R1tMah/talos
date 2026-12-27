"use client";

import { useMemo, type ReactNode } from "react";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { cardNames } from "@/lib/cardNames";
import type { GroupLineNames } from "@/lib/GroupLineNames";
import { cardOwnKeys } from "@/lib/cardOwnKeys";
import { useFeatures } from "@/lib/features/useFeatures";
import type { GroupCardData } from "@/lib/GroupCardData";
import { GroupCardDataContext } from "@/lib/GroupCardDataContext";
import { groupCardShown } from "@/lib/groupCardShown";
import { customJournalOf } from "@/lib/customJournalCard";
import { groupableCard } from "@/lib/groupableCards";
import { inheritLegacyPicks } from "@/lib/homeCards";
import { namedRows } from "@/lib/namedRows";
import { useHomeCards } from "@/lib/homeCardsData";
import { tabShown } from "@/lib/tabShown";
import { useCardRows } from "@/lib/useCardRows";
import { useIsOwner } from "@/lib/useIsOwner";

/**
 * Home's card data away from Home (the group page's Edit group), read when it mounts: the group
 * sheet inside gets the same preview and the same trackers as on Home. Chess shows only with a
 * chess.com account, as on Home. The sheet waits for what decides which cards are on Home, since
 * it sets an archived member aside when it opens, and for the picks, whose names it shows. Given a
 * function, it hands that the names and built-in labels the sheet's rename fields need, or null
 * when the picks couldn't be read.
 */
export function GroupCardDataSource({ children }: { children: ReactNode | ((lineNames: GroupLineNames | null) => ReactNode) }) {
  const { archived, chessKey, failed: archivedFailed } = useArchivedTabs();
  const owner = useIsOwner();
  const features = useFeatures();
  const { config, failed: cardsFailed } = useHomeCards();
  const names = useMemo(() => cardNames(config), [config]);
  const { rowsByCard, customJournalRows, journalsFailed } = useCardRows({ owner, shown: (k) => !!archived && tabShown(k, archived, owner), chessKey });
  const ready = owner !== null && (chessKey !== undefined || archivedFailed) && (customJournalRows !== null || journalsFailed) && (config !== null || cardsFailed);
  const titleOf = (id: string) => {
    const journal = customJournalOf(id);
    return journal ? customJournalRows?.find((j) => j.id === journal && j.dashboard_pinned !== false)?.name : groupableCard(id)?.title;
  };
  const picks = inheritLegacyPicks(config);
  const data: GroupCardData = {
    rowsOf: (id) => namedRows(id, rowsByCard[id] ?? [], names[id]),
    titleOf: (id) => (groupCardShown(id, archived, owner, features) && (id !== "chess" || chessKey) ? titleOf(id) : undefined),
    ownKeys: (id) => cardOwnKeys(id, picks, rowsByCard[id] ?? []),
  };
  if (!ready) return null;
  const lineNames: GroupLineNames | null = config && {
    names,
    builtIn: (card, key) => rowsByCard[card]?.find((r) => r.key === key)?.label,
    values: (card, key) => (rowsByCard[card] ?? []).flatMap((r) => (r.key === key && r.of !== undefined ? [{ of: r.of, label: r.label }] : [])),
  };
  return <GroupCardDataContext.Provider value={data}>{typeof children === "function" ? children(lineNames) : children}</GroupCardDataContext.Provider>;
}

