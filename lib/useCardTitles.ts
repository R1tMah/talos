"use client";

import { useMemo } from "react";
import { customJournalCard, customJournalOf } from "./customJournalCard";
import { GROUPABLE_CARDS, groupableCard } from "./groupableCards";
import { useJournals } from "./journalsData";

/**
 * Card titles for the group sheet and page, and every card id that can be in a group: the fixed
 * ones plus a card per custom journal. A journal card whose journal is gone (or hasn't loaded)
 * has no title, which is how a group leaves it out.
 */
export function useCardTitles() {
  const { rows } = useJournals();
  return useMemo(() => {
    const names = new Map((rows ?? []).map((j) => [j.id, j.name]));
    const customIds = (rows ?? []).map((j) => j.id);
    return {
      customJournalIds: customIds,
      allCards: [...GROUPABLE_CARDS.map((c) => c.id as string), ...customIds.map(customJournalCard)],
      titleOf: (id: string): string | undefined => {
        const journal = customJournalOf(id);
        return journal ? names.get(journal) : groupableCard(id)?.title;
      },
    };
  }, [rows]);
}
