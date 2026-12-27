"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/utils/supabase/client";
import { aiOffStore } from "./aiOffStore";

/**
 * Whether this user's AI is off (account_access.ai_enabled: their own choice in Settings > AI, or
 * the owner's in Settings > People): the last answer on this device until the fresh read lands,
 * null before the first read ever succeeds. Screens switch to no-AI mode only once it's known to
 * be off; the server refuses every Claude call for them whatever this says
 * (lib/claude/assertUnderCap.ts).
 */
export function useAiOff(): boolean | null {
  const off = useSyncExternalStore(aiOffStore.subscribe, aiOffStore.get, () => null);
  useEffect(() => {
    const db = createClient();
    db.auth.getClaims().then(async ({ data }) => {
      const userId = data?.claims?.sub;
      if (!userId) return;
      // By user_id: the owner reads every row.
      const { data: row, error } = await db.from("account_access").select("ai_enabled").eq("user_id", userId).maybeSingle();
      if (!error) aiOffStore.set(row?.ai_enabled === false);
    });
  }, []);
  return off;
}
