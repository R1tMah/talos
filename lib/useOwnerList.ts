"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { DEFAULT_STATUS_ROWS } from "./applicationStatuses";
import { DEFAULT_EXPERIENCE_ROWS } from "./experiences";
import { loadOwnerList } from "./loadOwnerList";
import type { ListKind, ListRow } from "./ownerLists";
import { DEFAULT_CATEGORY_ROWS } from "./spending";
import { useDataChanged } from "./undo";

const STARTING: Record<ListKind, ListRow[]> = { spend: DEFAULT_CATEGORY_ROWS, status: DEFAULT_STATUS_ROWS, experience: DEFAULT_EXPERIENCE_ROWS };

/**
 * One of the owner's lists, removed rows included. Reloads after any write or undo anywhere.
 * Until it loads (or if it can't be read) it's the starting list, so pickers always have
 * something to offer; `loaded` says which.
 */
export function useOwnerList(kind: ListKind) {
  const [rows, setRows] = useState<ListRow[] | null>(null);
  const reload = useCallback(async () => {
    const list = await loadOwnerList(createClient(), kind);
    if (list) setRows(list);
  }, [kind]);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  return { list: rows ?? STARTING[kind], loaded: rows != null };
}
