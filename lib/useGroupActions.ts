"use client";

import { useCallback } from "react";
import { createClient } from "@/utils/supabase/client";
import { dashboardSections } from "./dashboardSections";
import { cardHome } from "./cardHome";
import { GROUPABLE_CARDS } from "./groupableCards";
import { groupCardId } from "./groupCardId";
import { groupCardsIntoOrder } from "./groupCardsIntoOrder";
import { releaseGroupMembers } from "./releaseGroupMembers";
import { removeFromOrder } from "./removeFromOrder";
import type { Json } from "./database.types";
import type { TrackerGroup } from "./trackerGroup";

type Transform = (order: string[]) => string[];

/** Both sections as they stand with these groups: a card inside a group isn't a card of its own. */
function sectionsWith(order: string[], groups: TrackerGroup[]) {
  const inGroup = new Set(groups.flatMap((g) => g.memberIds));
  const free = GROUPABLE_CARDS.map((c) => c.id as string).filter((id) => !inGroup.has(id));
  return dashboardSections(
    [...groups.map((g) => groupCardId(g.id)), ...free.filter((id) => cardHome(id) === "main")],
    free.filter((id) => cardHome(id) === "once"),
    order,
  );
}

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
export function useGroupActions({ order, groups, reload, commitOrder }: {
  order: string[] | null;
  groups: TrackerGroup[] | null;
  reload: () => Promise<boolean>;
  commitOrder: (next: string[], change: Transform) => void;
}) {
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
  }, [groups, save]);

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
  }, [groups, save]);

  const ungroup = useCallback((group: TrackerGroup) => {
    if (!groups) return Promise.resolve(false);
    return write((o) => {
      const sections = sectionsWith(o, groups);
      const main = sections.main.includes(groupCardId(group.id));
      return releaseGroupMembers(o, group.id, group.memberIds, main ? "main" : "once", main ? sections.main : sections.once, true);
    }, (p_card_ids) => createClient().rpc("ungroup_tracker_group", { p_id: group.id, p_card_ids }));
  }, [groups, write]);

  return { create, update, ungroup };
}
