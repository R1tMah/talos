"use client";

import { useCallback, useEffect, useMemo } from "react";
import { createClient } from "@/utils/supabase/client";
import { DEFAULT_STATUS_ROWS } from "./applicationStatuses";
import { DEFAULT_EXPERIENCE_ROWS } from "./experiences";
import { lastKnown } from "./lastKnown";
import { loadOwnerList } from "./loadOwnerList";
import type { ListKind, ListRow } from "./ownerLists";
import { DEFAULT_CATEGORY_ROWS } from "./spending";
import { useDataChanged } from "./undo";
import { useLastKnownRead } from "./useLastKnownRead";

const STARTING: Record<ListKind, ListRow[]> = { spend: DEFAULT_CATEGORY_ROWS, status: DEFAULT_STATUS_ROWS, experience: DEFAULT_EXPERIENCE_ROWS };

/**
 * One of the owner's lists, removed rows included. Reloads after any write or undo anywhere.
 * Until it loads it's the last known list (lib/lastKnown.ts), or else the starting list, so
 * pickers always have something to offer. `loaded` is true only once this screen's read landed:
 * what's matched against the list (an import's statuses) waits for it.
 */
export function useOwnerList(kind: ListKind) {
  // Bump the version whenever ListRow changes shape.
  const store = useMemo(() => lastKnown<ListRow[]>(`talos.cache.ownerList.${kind}`, { version: 1 }), [kind]);
  const { data: rows, fresh, run } = useLastKnownRead(store);
  const reload = useCallback(async () => {
    await run(async () => {
      const list = await loadOwnerList(createClient(), kind);
      if (!list) throw new Error(`${kind} list read failed`);
      return list;
    });
  }, [kind, run]);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  return { list: rows ?? STARTING[kind], loaded: fresh && rows != null };
}
