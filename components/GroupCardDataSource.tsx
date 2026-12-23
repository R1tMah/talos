"use client";

import type { ReactNode } from "react";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { cardOwnKeys } from "@/lib/cardOwnKeys";
import { useFeatures } from "@/lib/features/useFeatures";
import type { GroupCardData } from "@/lib/GroupCardData";
import { GroupCardDataContext } from "@/lib/GroupCardDataContext";
import { groupCardShown } from "@/lib/groupCardShown";
import { customJournalOf } from "@/lib/customJournalCard";
import { groupableCard } from "@/lib/groupableCards";
import { inheritLegacyPicks } from "@/lib/homeCards";
import { useHomeCards } from "@/lib/homeCardsData";
import { tabShown } from "@/lib/tabShown";
import { useCardRows } from "@/lib/useCardRows";
import { useIsOwner } from "@/lib/useIsOwner";

/**
 * Home's card data away from Home (the group page's Edit group), read when it mounts: the group
 * sheet inside gets the same preview and the same trackers as on Home. Chess shows only with a
 * chess.com account, as on Home. The sheet waits for what decides which cards are on Home, since
 * it sets an archived member aside when it opens.
 */
export function GroupCardDataSource({ children }: { children: ReactNode }) {
  const { archived, chessKey, failed: archivedFailed } = useArchivedTabs();
  const owner = useIsOwner();
  const features = useFeatures();
  const { config } = useHomeCards();
  const { rowsByCard, customJournalRows, journalsFailed } = useCardRows({ owner, shown: (k) => !!archived && tabShown(k, archived, owner), chessKey });
  const ready = owner !== null && (chessKey !== undefined || archivedFailed) && (customJournalRows !== null || journalsFailed);
  const titleOf = (id: string) => {
    const journal = customJournalOf(id);
    return journal ? customJournalRows?.find((j) => j.id === journal && j.dashboard_pinned !== false)?.name : groupableCard(id)?.title;
  };
  const picks = inheritLegacyPicks(config);
  const data: GroupCardData = {
    rowsOf: (id) => rowsByCard[id] ?? [],
    titleOf: (id) => (groupCardShown(id, archived, owner, features) && (id !== "chess" || chessKey) ? titleOf(id) : undefined),
    ownKeys: (id) => cardOwnKeys(id, picks, rowsByCard[id] ?? []),
  };
  if (!ready) return null;
  return <GroupCardDataContext.Provider value={data}>{children}</GroupCardDataContext.Provider>;
}
