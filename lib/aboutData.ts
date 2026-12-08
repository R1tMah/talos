"use client";

// The owner's edits to Settings > About (public.about_edits), loaded once and saved from the
// About page. Until they load, `edits` is undefined; if they can't load, About shows the
// built-in text and saving is refused, so a failed read never wipes the saved edits.

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { cleanEdits, parseEdits, type AboutEdits } from "./about";

export function useAboutEdits() {
  // undefined: loading. null: couldn't load.
  const [edits, setEdits] = useState<AboutEdits | null | undefined>(undefined);

  useEffect(() => {
    createClient().from("about_edits").select("texts").eq("id", 1).maybeSingle()
      .then(({ data, error }) => setEdits(error ? null : parseEdits(data?.texts)));
  }, []);

  /** Saves every edit at once (what isn't in `next` goes back to the built-in text). True if it saved. */
  const save = useCallback(async (next: Record<string, unknown>) => {
    const texts = cleanEdits(next);
    const { data, error } = await createClient()
      .from("about_edits")
      .update({ texts, updated_at: new Date().toISOString() })
      .eq("id", 1)
      .select("id");
    // No row back means RLS let nothing through: not saved, whatever the error says.
    if (error || !data?.length) return false;
    setEdits(texts);
    return true;
  }, []);

  return { edits, save };
}
