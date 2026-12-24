"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { loadSavedResumeTexts, type SavedResumeText } from "./loadSavedResumeTexts";
import type { ResumeOwner } from "./resumeData";
import { useDataChanged } from "./undo";

/** The resumes saved for this job, as Copy as prompt material. `saved` is null until read. */
export function useSavedResumeTexts({ kind, id }: ResumeOwner): { saved: SavedResumeText[] | null; failed: boolean } {
  const [saved, setSaved] = useState<SavedResumeText[] | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    const out = await loadSavedResumeTexts(createClient(), { kind, id });
    setFailed(!out);
    if (out) setSaved(out);
  }, [kind, id]);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);

  return { saved, failed };
}
