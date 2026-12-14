"use client";

import { createClient } from "@/utils/supabase/client";
import { aboutAllText, aboutSections, parseEdits, technicalSections, type AboutWatchTab } from "./about";
import type { WatchKind } from "./watch/types";

/**
 * Reads the live archived tabs, Watch sources, and owner's About edits, and returns the
 * combined General + Technical app context for the clipboard.
 */
export async function buildAppContext(): Promise<string> {
  const db = createClient();
  const [settingsRes, watchRes, editsRes] = await Promise.all([
    db.from("settings").select("archived_tabs").eq("id", 1).maybeSingle(),
    db.from("watch_sources").select("title, kind, enabled").order("position").order("created_at"),
    db.from("about_edits").select("texts").eq("id", 1).maybeSingle(),
  ]);
  const archived = new Set<string>(settingsRes.data?.archived_tabs ?? []);
  const watch: AboutWatchTab[] | null = watchRes.error
    ? null
    : watchRes.data.map((r) => ({ title: r.title, kind: r.kind as WatchKind, enabled: r.enabled }));
  const edits = editsRes.error ? {} : parseEdits(editsRes.data?.texts);
  return aboutAllText(aboutSections(archived, watch, edits), technicalSections(edits));
}
