"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

/**
 * A job's opportunity id (contract §4) from its application or to-apply id, through SQL's
 * opportunity_id() so merged rows resolve the same way events were linked. Undefined while
 * loading, "failed" when the read fails, null when the caller can't see it.
 */
export function useJobOpportunityId(recordId: string) {
  const [id, setId] = useState<string | null | undefined | "failed">(undefined);
  useEffect(() => {
    let live = true;
    createClient().rpc("opportunity_id", { p_record_id: recordId })
      .then(({ data, error }) => live && setId(error ? "failed" : (data ?? null)));
    return () => {
      live = false;
    };
  }, [recordId]);
  return id;
}
