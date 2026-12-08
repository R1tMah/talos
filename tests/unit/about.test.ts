// Settings > About stays complete: every tab the app knows has a description, and the
// copied text has the three sections in order with live archived/paused marks. The owner's
// edits replace only the descriptions they touch, and only known, changed text is saved.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ABOUT_GENERAL, ABOUT_MAX, ABOUT_TABS, WATCH_KINDS,
  aboutDefaults, aboutSections, aboutText, cleanEdits, parseEdits, watchKey,
} from "@/lib/about";
import { GROUPS } from "@/lib/tabGroups";
import { ARCHIVABLE, CHAT_TABS, ONCE_IN_A_WHILE } from "@/lib/tabs";

const ROOT = new URL("../../", import.meta.url).pathname;
const read = (p: string) => readFileSync(`${ROOT}${p}`, "utf8");

describe("about", () => {
  const keys = new Set(ABOUT_TABS.map((t) => t.key));

  it("describes every tab in lib/tabs.ts and lib/tabGroups.ts (add new tabs to lib/about.ts)", () => {
    const known = [
      ...ARCHIVABLE.map((t) => t.key),
      ...CHAT_TABS.map((t) => t.key),
      ...ONCE_IN_A_WHILE.map((t) => t.key),
      ...Object.values(GROUPS).flatMap((g) => g.map((t) => t.key)),
    ];
    expect(known.filter((k) => !keys.has(k))).toEqual([]);
  });

  it("lists each tab once, and no tab key collides with the other edit keys", () => {
    expect(keys.size).toBe(ABOUT_TABS.length);
    expect(keys.has("general")).toBe(false);
    expect([...keys].filter((k) => k.startsWith("watch:"))).toEqual([]);
  });

  it("builds General, Tabs and Watch sections with live marks", () => {
    const text = aboutText(aboutSections(new Set(["runs"]), [
      { title: "Blazers", kind: "espn_team", enabled: true },
      { title: "Commute", kind: "transit", enabled: false },
    ]));
    expect(text.indexOf("General:")).toBe(0);
    expect(text).toContain(`General:\n${ABOUT_GENERAL}\n\nTabs currently supported:`);
    expect(text.indexOf("Tabs currently supported:")).toBeGreaterThan(0);
    expect(text.indexOf("Watch tabs:")).toBeGreaterThan(text.indexOf("Tabs currently supported:"));
    expect(text).toContain("- Runs (TALOS, archived):");
    expect(text).toContain(`- Blazers (Team): ${WATCH_KINDS.espn_team.about}`);
    expect(text).toContain("- Commute (Train departures, paused):");
  });

  it("says so when there are no Watch tabs or they failed to load", () => {
    expect(aboutText(aboutSections(new Set(), []))).toContain("Watch tabs:\n- None set up yet.");
    expect(aboutText(aboutSections(new Set(), null))).toContain("Couldn't load Watch tabs.");
  });
});

describe("about edits", () => {
  const watch = [
    { title: "Blazers", kind: "espn_team" as const, enabled: true },
    { title: "Lakers", kind: "espn_team" as const, enabled: true },
  ];

  it("an edit replaces only its own description, and is marked edited", () => {
    const sections = aboutSections(new Set(["runs"]), watch, { runs: "Just my runs.", general: "Mine.\n\nTwo paragraphs." });
    const text = aboutText(sections);
    expect(text).toContain("General:\nMine.\n\nTwo paragraphs.\n\nTabs currently supported:");
    // The label and marks still come from the app.
    expect(text).toContain("- Runs (TALOS, archived): Just my runs.");
    const weight = ABOUT_TABS.find((t) => t.key === "weight")!;
    expect(text).toContain(`- Weight (TALOS): ${weight.about}`);
    const tabs = sections[1].items;
    expect(tabs.find((i) => i.key === "runs")!.edited).toBe(true);
    expect(tabs.find((i) => i.key === "weight")!.edited).toBe(false);
  });

  it("a Watch kind's edit shows on every Watch tab of that kind", () => {
    const text = aboutText(aboutSections(new Set(), watch, { [watchKey("espn_team")]: "my teams" }));
    expect(text).toContain("- Blazers (Team): my teams");
    expect(text).toContain("- Lakers (Team): my teams");
  });

  it("saves only known keys whose text differs from the built-in text", () => {
    const runs = ABOUT_TABS.find((t) => t.key === "runs")!.about;
    expect(cleanEdits({
      runs, // unchanged: no edit
      weight: "  ", // emptied: back to the default
      chess: "Rated games only.\r\n",
      [watchKey("weather")]: "  rain or shine  ",
      nope: "a removed tab", // unknown key
      general: 42, // not text
    })).toEqual({ chess: "Rated games only.", [watchKey("weather")]: "  rain or shine" });
  });

  it("keeps the owner's line breaks and cuts text past the limit", () => {
    expect(cleanEdits({ general: "one\ntwo\n\n\nthree" }).general).toBe("one\ntwo\n\n\nthree");
    expect(cleanEdits({ runs: "x".repeat(ABOUT_MAX + 50) }).runs).toHaveLength(ABOUT_MAX);
  });

  it("reads anything that isn't an object of texts as no edits", () => {
    for (const raw of [null, undefined, "text", 3, ["runs"]]) expect(parseEdits(raw)).toEqual({});
    expect(parseEdits({ runs: "mine", bogus: "x" })).toEqual({ runs: "mine" });
  });

  it("has a default for every editable key: General, each tab and each Watch kind", () => {
    const d = aboutDefaults();
    expect(d.size).toBe(1 + ABOUT_TABS.length + Object.keys(WATCH_KINDS).length);
    for (const v of d.values()) expect(v.length).toBeLessThanOrEqual(ABOUT_MAX);
  });

  it("the table is in the backup, and owner-only", () => {
    expect(read("lib/backup.ts")).toContain('"about_edits"');
    const sql = read("supabase/migrations/20261208100000_about_edits.sql");
    expect(sql).toContain("enable row level security");
    expect(sql).toMatch(/grant update \(texts, updated_at\) on public\.about_edits to authenticated/);
    expect(sql).not.toMatch(/grant[^;]*\b(insert|delete)\b[^;]*about_edits/i);
  });
});
