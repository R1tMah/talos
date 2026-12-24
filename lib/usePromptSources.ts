"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { loadPromptSources, type PromptSources } from "./loadPromptSources";
import { useDataChanged } from "./undo";

/** The base resumes and the prompt wording, for Copy as prompt and Files & prompt. */
export function usePromptSources() {
  const [data, setData] = useState<PromptSources | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");

  const reload = useCallback(async () => {
    const out = await loadPromptSources(createClient());
    if (!out) return setState("failed");
    setData(out);
    setState("ready");
  }, []);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);

  return { data, state, reload };
}
