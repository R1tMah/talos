"use client";

import { createClient } from "@/utils/supabase/client";
import { aboutAllText, aboutSections, parseEdits, technicalSections, type AboutWatchTab } from "./about";
import { aboutUserText } from "./aboutUserText";
import type { WatchKind } from "./watch/types";

/**
 * Reads the live archived tabs, Watch sources, and owner's About edits, and returns the app
 * context for the clipboard. A planning chat needs only what users see; the Technical half is
 * more than twice its size. Copy app context also carries the product docs (NOW, PRODUCT,
 * DECISIONS, ROADMAP), which talk about the owner's plans, so Copy user context never does.
 */
export async function buildAppContext(part: "users" | "all"): Promise<string> {
  const db = createClient();
  const [settingsRes, watchRes, editsRes, docs] = await Promise.all([
    db.from("settings").select("archived_tabs").eq("id", 1).maybeSingle(),
    db.from("watch_sources").select("title, kind, enabled").order("position").order("created_at"),
    db.from("about_edits").select("texts").eq("id", 1).maybeSingle(),
    part === "all" ? productDocs() : null,
  ]);
  const archived = new Set<string>(settingsRes.data?.archived_tabs ?? []);
  const watch: AboutWatchTab[] | null = watchRes.error
    ? null
    : watchRes.data.map((r) => ({ title: r.title, kind: r.kind as WatchKind, enabled: r.enabled }));
  const edits = editsRes.error ? {} : parseEdits(editsRes.data?.texts);
  if (part === "users") return aboutUserText(edits);
  return `${aboutAllText(aboutSections(archived, watch, edits), technicalSections(edits))}\n\n---\n\n${docs}`;
}

// Throws rather than copying the context without them, so Copy app context shows Failed.
async function productDocs(): Promise<string> {
  const res = await fetch("/api/product-docs", { cache: "no-store" });
  if (!res.ok) throw new Error(`product docs: ${res.status}`);
  return res.text();
}
