"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { readGroupRows } from "./readGroupRows";
import type { TrackerGroup } from "./trackerGroup";
import { useDataChanged } from "./undo";

/** The user's groups, oldest first. `groups` is null until the first read; `failed` after a read that didn't work. */
export function useTrackerGroupList() {
  const [groups, setGroups] = useState<TrackerGroup[] | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    const { data, error } = await createClient().from("tracker_groups")
      .select("id, name, icon, member_ids, rows").is("deleted_at", null).order("created_at");
    setFailed(!!error);
    if (error) return false;
    setGroups(data.map((g) => ({ id: g.id, name: g.name, icon: g.icon, memberIds: g.member_ids, rows: readGroupRows(g.rows) })));
    return true;
  }, []);

  useDataChanged(reload);
  useEffect(() => {
    void reload();
  }, [reload]);

  return { groups, failed, reload };
}
