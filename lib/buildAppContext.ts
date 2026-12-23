"use client";

import { createClient } from "@/utils/supabase/client";
import { aboutAllText, aboutSections, aboutText, parseEdits, technicalSections, type AboutWatchTab } from "./about";
import type { WatchKind } from "./watch/types";

/**
 * Reads the live archived tabs, Watch sources, and owner's About edits, and returns the app
 * context for the clipboard. General alone is what a planning chat needs; the Technical half
 * is more than twice its size.
 */
export async function buildAppContext(part: "general" | "all"): Promise<string> {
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
  const sections = aboutSections(archived, watch, edits);
  return part === "general" ? aboutText(sections) : aboutAllText(sections, technicalSections(edits));
}
