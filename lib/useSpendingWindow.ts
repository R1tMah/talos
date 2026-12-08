"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { loadSpendingWindow } from "./loadSpendingWindow";
import { DEFAULT_WINDOW, type SpendingWindow } from "./spending";
import { useDataChanged } from "./undo";

/**
 * The window Spending counts over. Until it loads (or if it can't be read) it's the default
 * window, and `failed` says it couldn't be read. A save reloads it everywhere.
 */
export function useSpendingWindow() {
  const [win, setWin] = useState<SpendingWindow | null>(null);
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    const w = await loadSpendingWindow(createClient());
    setFailed(!w);
    if (w) setWin(w);
  }, []);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  return { window: win ?? DEFAULT_WINDOW, loaded: win != null, failed };
}
