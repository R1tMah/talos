// The "How Talos works" page can't silently drift from About: every tab a regular user has
// (not ownerOnly, not off) must be named somewhere on it.

import { describe, expect, it } from "vitest";
import { ABOUT_TABS } from "@/lib/about";
import { HOW_TALOS_WORKS } from "@/lib/howTalosWorks";

// What the page calls a tab, where it isn't the label.
const TERM: Record<string, string> = {
  personal: "Personal Journal",
  experiences: "Recommendations",
  account: "Your account",
  resume: "Resume",
  longterm: "Seasons",
  letters: "Future Letters",
  extension: "Chrome extension",
  connector: "Claude connector",
  export: "Export trackers",
  "home-cards": "Dashboard cards",
  "weekly-email": "Weekly email",
  eod: "End of day",
  workout: "Lifts",
  sysdesign: "System Design",
  aiassisted: "AI-Assisted",
};

describe("how Talos works", () => {
  const text = HOW_TALOS_WORKS.flatMap((s) => [s.title, ...s.body, ...(s.examples ?? [])]).join("\n").toLowerCase();

  it("mentions every tab a regular user has", () => {
    const missing = ABOUT_TABS.filter((t) => !t.ownerOnly && !t.off && !text.includes((TERM[t.key] ?? t.label).toLowerCase())).map((t) => t.key);
    expect(missing).toEqual([]);
  });

  it("has unique section ids and no jargon", () => {
    expect(new Set(HOW_TALOS_WORKS.map((s) => s.id)).size).toBe(HOW_TALOS_WORKS.length);
    const plain = text.replace("/api/mcp", "");
    for (const word of ["mcp", "supabase", "cron", "rls", "next.js"]) expect(plain).not.toMatch(new RegExp(`\\b${word}\\b`));
  });
});
