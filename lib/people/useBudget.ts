"use client";

import { useCallback, useEffect, useState } from "react";
import type { Budget } from "@/lib/claude/Budget";
import { readBudget } from "@/lib/claude/readBudget";
import { createClient } from "@/utils/supabase/client";

/** One account's Claude caps and spend (owner only): read on their page, not per row of People. */
export function useBudget(userId: string) {
  const [budget, setBudget] = useState<Budget | "failed" | null>(null);
  const reload = useCallback(async () => {
    setBudget(await readBudget(createClient(), userId).catch(() => "failed" as const));
  }, [userId]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { budget, reload };
}
