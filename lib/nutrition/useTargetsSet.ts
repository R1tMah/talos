"use client";

import { useCallback, useEffect, useState } from "react";
import { useDataChanged } from "@/lib/undo";
import { createClient } from "@/utils/supabase/client";

/**
 * Whether the user ever set targets: a live phase with a calorie target (see showTargets). Null
 * until the read lands; a failed read counts as no, so the totals still show.
 */
export function useTargetsSet(): boolean | null {
  const [set, setSet] = useState<boolean | null>(null);
  const read = useCallback(async () => {
    const { data, error } = await createClient()
      .from("phases").select("id").is("deleted_at", null).not("calorie_target", "is", null).limit(1);
    setSet(!error && (data?.length ?? 0) > 0);
  }, []);
  useDataChanged(read);
  useEffect(() => {
    read();
  }, [read]);
  return set;
}
