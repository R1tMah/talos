import type { createClient } from "@/utils/supabase/client";

export async function loadMacroTargets(db: ReturnType<typeof createClient>, date: string) {
  return db.from("macro_targets").select("carbs_g, fat_g")
    .lte("effective_on", date).order("effective_on", { ascending: false }).limit(1).maybeSingle();
}
