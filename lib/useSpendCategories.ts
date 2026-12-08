"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { loadSpendCategories } from "./loadSpendCategories";
import { DEFAULT_CATEGORY_ROWS, type SpendCategoryRow } from "./spending";
import { useDataChanged } from "./undo";

/**
 * The owner's spending categories, removed ones included. Reloads after any write or undo
 * anywhere. Until they load (or if they can't be read) it's the starting list, so pickers
 * always have something to offer.
 */
export function useSpendCategories() {
  const [rows, setRows] = useState<SpendCategoryRow[] | null>(null);
  const reload = useCallback(async () => {
    const list = await loadSpendCategories(createClient());
    if (list) setRows(list);
  }, []);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  return { list: rows ?? DEFAULT_CATEGORY_ROWS, loaded: rows != null };
}
