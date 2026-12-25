"use client";

import { useCallback } from "react";
import { customJournalCard } from "./customJournalCard";
import { journalsGroup } from "./journalsGroup";
import { useDashboardOrder } from "./useDashboardOrder";
import { useGroupActions } from "./useGroupActions";
import { useTrackerGroupList } from "./useTrackerGroupList";

/**
 * Puts a new category's Home card in the group that holds the other journals, when there is one,
 * so it doesn't land on the Dashboard alone. Resolves whether it joined.
 */
export function useJoinJournalsGroup() {
  const { groups, reload } = useTrackerGroupList();
  const { order, replace } = useDashboardOrder();
  const commitOrder = useCallback((next: string[]) => replace(next), [replace]);
  const actions = useGroupActions({ order, groups, reload, commitOrder });
  return async (journalId: string) => {
    const group = journalsGroup(groups);
    if (!group) return false;
    return actions.update(group, { name: group.name, icon: group.icon, rows: group.rows, memberIds: [...group.memberIds, customJournalCard(journalId)] });
  };
}
