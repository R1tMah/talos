"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { loadResumeSummary } from "./loadResumeSummary";
import type { ResumeSummary } from "./ResumeSummary";
import { useDataChanged } from "./undo";

/** The Resume page's row summaries, read on mount and again after any write or Undo. Null until the first read. */
export function useResumeSummary(): ResumeSummary | null {
  const [summary, setSummary] = useState<ResumeSummary | null>(null);
  const reload = useCallback(async () => {
    try {
      setSummary(await loadResumeSummary(createClient()));
    } catch {
      setSummary({ templates: null, bank: null, prompt: null });
    }
  }, []);
  useDataChanged(reload);
  useEffect(() => {
    void reload();
  }, [reload]);
  return summary;
}
