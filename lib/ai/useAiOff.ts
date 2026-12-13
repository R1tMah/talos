"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/utils/supabase/client";

const KEY = "talos.aiOff";
let value: boolean | null | undefined;
const listeners = new Set<() => void>();

function get(): boolean | null {
  if (value === undefined) {
    try {
      const raw = localStorage.getItem(KEY);
      value = raw === "1" ? true : raw === "0" ? false : null;
    } catch {
      value = null;
    }
  }
  return value;
}

function set(v: boolean) {
  if (value === v) return;
  value = v;
  try {
    localStorage.setItem(KEY, v ? "1" : "0");
  } catch {
    // private mode or full: memory still works for this visit
  }
  listeners.forEach((fn) => fn());
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/**
 * Whether the owner switched this user's AI off (account_access.ai_enabled, Settings > Users):
 * the last answer on this device until the fresh read lands, null before the first read ever
 * succeeds. Screens switch to no-AI mode only once it's known to be off; the server refuses
 * every Claude call for them whatever this says (lib/claude/assertUnderCap.ts).
 */
export function useAiOff(): boolean | null {
  const off = useSyncExternalStore(subscribe, get, () => null);
  useEffect(() => {
    const db = createClient();
    db.auth.getClaims().then(async ({ data }) => {
      const userId = data?.claims?.sub;
      if (!userId) return;
      // By user_id: the owner reads every row.
      const { data: row, error } = await db.from("account_access").select("ai_enabled").eq("user_id", userId).maybeSingle();
      if (!error) set(row?.ai_enabled === false);
    });
  }, []);
  return off;
}
