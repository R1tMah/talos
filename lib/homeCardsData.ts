"use client";

// The owner's home-card picks (public.home_cards), loaded once per screen and saved from
// Settings > Home cards. Until it loads (or if it can't), cards show their defaults.

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { CardConfig } from "./homeCards";
import { homeCardsCache } from "./homeCardsCache";
import { lastKnown } from "./lastKnown";
import { useLastKnownRead } from "./useLastKnownRead";
import { withCardPicks } from "./withCardPicks";

/**
 * With `cached`, the picks start from the last known ones (lib/lastKnown.ts), for Home to draw at
 * once; an edit that saves them waits for `fresh`. `save` builds on the picks shown, so a screen
 * that saves leaves `cached` off.
 */
export function useHomeCards({ cached = false }: { cached?: boolean } = {}) {
  const [store] = useState(() => cached ? homeCardsCache() : lastKnown<CardConfig>(null, { version: 1 }));
  const { data: config, failed: readFailed, fresh, run } = useLastKnownRead(store);
  // The latest save says whether picks failed, once there is one; until then, the read does.
  const [saveFailed, setSaveFailed] = useState<boolean | null>(null);

  useEffect(() => {
    void run(async () => {
      const { data, error } = await createClient().from("home_cards").select("rows").eq("id", 1).maybeSingle();
      if (error) throw error;
      const rows = data?.rows;
      return rows && typeof rows === "object" && !Array.isArray(rows) ? (rows as CardConfig) : {};
    });
  }, [run]);

  /** Saves one card's rows; `null` puts it back to its defaults. */
  const save = useCallback(async (card: string, keys: string[] | null) => {
    const before = config ?? {};
    const next = withCardPicks(before, card, keys);
    store.set(next);
    setSaveFailed(false);
    const { error } = await createClient().from("home_cards").update({ rows: next as never, updated_at: new Date().toISOString() }).eq("id", 1);
    if (error) {
      store.set(before);
      setSaveFailed(true);
    }
  }, [config, store]);

  // For a write that already saved the picks (a dashboard edit): show them without saving again.
  return { config, failed: saveFailed ?? readFailed, fresh, save, replace: store.set };
}
