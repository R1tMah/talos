"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { lastKnown } from "./lastKnown";
import { mergeGroupCards } from "./mergeGroupCards";
import { readGroupRows } from "./readGroupRows";
import type { TrackerGroup } from "./trackerGroup";
import { useDataChanged } from "./undo";
import { useLastKnownRead } from "./useLastKnownRead";

/**
 * The user's groups, oldest first. `groups` is null until the first read; `failed` after a read
 * that didn't work. With `cached`, it starts from the last known groups (lib/lastKnown.ts), for
 * Home to draw at once; writes that build on them wait for `fresh`. Screens that save groups
 * leave `cached` off, so they never start from old ones.
 */
export function useTrackerGroupList({ cached = false }: { cached?: boolean } = {}) {
  // Bump the version whenever TrackerGroup changes shape. 2: merged cards (lib/MERGED_CARDS.ts) are read as their new card.
  // 3: LeetCode and the mocks merged into Preparation.
  const [store] = useState(() => lastKnown<TrackerGroup[]>(cached ? "talos.cache.trackerGroups" : null, { version: 3 }));
  const { data: groups, failed, fresh, run } = useLastKnownRead(store);

  const reload = useCallback(() => run(async () => {
    const { data, error } = await createClient().from("tracker_groups")
      .select("id, name, icon, member_ids, rows").is("deleted_at", null).order("created_at");
    if (error) throw error;
    return mergeGroupCards(data.map((g) => ({ id: g.id, name: g.name, icon: g.icon, memberIds: g.member_ids, rows: readGroupRows(g.rows) })));
  }), [run]);

  useDataChanged(reload);
  useEffect(() => {
    void reload();
  }, [reload]);

  return { groups, failed, fresh, reload };
}
