"use client";

import { useEffect } from "react";
import { createClient } from "@/utils/supabase/client";
import { lastKnown } from "./lastKnown";
import { useLastKnownRead } from "./useLastKnownRead";

const store = lastKnown<boolean>("talos.cache.isOwner", { version: 1 });

/**
 * Whether the signed-in user is the owner (public.is_owner()): the last known answer
 * (lib/lastKnown.ts) until the read lands, then null until known, and false if the read fails with
 * nothing known. The server checks for itself whatever this says.
 */
export function useIsOwner(): boolean | null {
  const { data, failed, run } = useLastKnownRead(store);
  useEffect(() => {
    void run(async () => {
      const { data, error } = await createClient().rpc("is_owner");
      if (error) throw error;
      return data === true;
    });
  }, [run]);
  return data ?? (failed ? false : null);
}
