"use client";

import { useCallback } from "react";
import { createClient } from "@/utils/supabase/client";
import { groupCardId } from "./groupCardId";
import { groupCardsIntoOrder } from "./groupCardsIntoOrder";
import { releaseGroupMembers } from "./releaseGroupMembers";
import { removeFromOrder } from "./removeFromOrder";
import { sectionsWith as sectionsWithJournals } from "./sectionsWith";
import type { Json } from "./database.types";
import type { TrackerGroup } from "./trackerGroup";

type Transform = (order: string[]) => string[];

export interface GroupValues {
  name: string;
  icon: string;
  memberIds: string[];
  rows: TrackerGroup["rows"];
}

/**
 * Creating, editing and ungrouping. Each is one database call that saves the group and the
 * dashboard order together; `commitOrder` then gets the new saved order, and the same change as a
 * function, to apply to an unsaved draft too. Every write answers true when it saved.
 */
export function useGroupActions({ order, groups, customJournalIds = [], reload, commitOrder }: {
  order: string[] | null;
  groups: TrackerGroup[] | null;
  /** Ids of the custom journals, each a card of its own. */
  customJournalIds?: string[];
  reload: () => Promise<boolean>;
  commitOrder: (next: string[], change: Transform) => void;
}) {
  const sectionsWith = useCallback((o: string[], g: TrackerGroup[]) => sectionsWithJournals(o, g, customJournalIds), [customJournalIds]);

  const write = useCallback(async (change: Transform, call: (card_ids: string[]) => PromiseLike<{ error: unknown }>) => {
    if (!order) return false;
    const next = change(order);
    try {
      const { error } = await call(next);
      if (error) return false;
      await reload();
      commitOrder(next, change);
      return true;
    } catch {
      return false;
    }
  }, [order, reload, commitOrder]);

  const save = useCallback((id: string, v: GroupValues, change: Transform) =>
    write(change, (p_card_ids) => createClient().rpc("save_tracker_group", {
      p_id: id, p_name: v.name.trim(), p_icon: v.icon, p_member_ids: v.memberIds, p_rows: v.rows as Json, p_card_ids,
    })), [write]);

  /** Anchors the new group where `v.memberIds[0]` is, in whichever section that is. */
  const create = useCallback((v: GroupValues) => {
    if (!groups) return Promise.resolve(false);
    const id = crypto.randomUUID();
    return save(id, v, (o) => {
      const sections = sectionsWith(o, groups);
      const main = sections.main.includes(v.memberIds[0]);
      return groupCardsIntoOrder(o, id, v.memberIds, main ? "main" : "once", main ? sections.main : sections.once);
    });
  }, [groups, save, sectionsWith]);

  const update = useCallback((group: TrackerGroup, v: GroupValues) => {
    if (!groups) return Promise.resolve(false);
    const added = v.memberIds.filter((m) => !group.memberIds.includes(m));
    const removed = group.memberIds.filter((m) => !v.memberIds.includes(m));
    return save(group.id, v, (o) => {
      const after = groups.map((g) => (g.id === group.id ? { ...g, memberIds: v.memberIds } : g));
      const sections = sectionsWith(removeFromOrder(o, added), after);
      const main = sections.main.includes(groupCardId(group.id));
      const ids = (main ? sections.main : sections.once).filter((id) => !removed.includes(id));
      return releaseGroupMembers(removeFromOrder(o, added), group.id, removed, main ? "main" : "once", ids, false);
    });
  }, [groups, save, sectionsWith]);

  const ungroup = useCallback((group: TrackerGroup) => {
    if (!groups) return Promise.resolve(false);
    return write((o) => {
      const sections = sectionsWith(o, groups);
      const main = sections.main.includes(groupCardId(group.id));
      return releaseGroupMembers(o, group.id, group.memberIds, main ? "main" : "once", main ? sections.main : sections.once, true);
    }, (p_card_ids) => createClient().rpc("ungroup_tracker_group", { p_id: group.id, p_card_ids }));
  }, [groups, write, sectionsWith]);

  return { create, update, ungroup };
}
