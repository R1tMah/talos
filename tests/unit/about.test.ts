// Settings > About stays complete: every tab the app knows has a description, and the
// copied text has the three sections in order with live archived/paused marks. The owner's
// edits replace only the descriptions they touch, and only known, changed text is saved.

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ABOUT_GENERAL, ABOUT_MAX, ABOUT_TABS, EDITS_MAX_BYTES, TECH_MAX, WATCH_KINDS,
  aboutAllText, aboutDefaults, aboutSections, aboutText, cleanEdits, editsBytes, maxFor, parseEdits, technicalSections, technicalText, watchKey,
} from "@/lib/about";
import { ABOUT_TECHNICAL } from "@/lib/aboutTechnical";
import { MODEL } from "@/lib/agent/run";
import { TOOLS } from "@/lib/agent/tools";
import { CONNECTOR_TOOLS } from "@/lib/connector/registry";
import { ARCHITECT_MODEL } from "@/lib/learning/architect";
import { TUTOR_MODEL } from "@/lib/learning/tutor";
import { DEFAULT_MODELS } from "@/lib/mock/score";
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
    expect(text).toContain("- Commute (Boston MBTA, paused):");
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
    expect(d.size).toBe(1 + ABOUT_TABS.length + Object.keys(WATCH_KINDS).length + ABOUT_TECHNICAL.length);
    for (const [k, v] of d) expect(v.length, k).toBeLessThanOrEqual(maxFor(k));
  });

  it("the table is in the backup, and owner-only", () => {
    expect(read("lib/backupTables.ts")).toContain('"about_edits"');
    const sql = read("supabase/migrations/20261208100000_about_edits.sql");
    expect(sql).toContain("enable row level security");
    expect(sql).toMatch(/grant update \(texts, updated_at\) on public\.about_edits to authenticated/);
    expect(sql).not.toMatch(/grant[^;]*\b(insert|delete)\b[^;]*about_edits/i);
  });
});

// The Technical view names what exists, so adding a tool, a cron job, an undoable table, an env
// var or a model without describing it fails here.
describe("about, technical view", () => {
  const section = (key: string) => ABOUT_TECHNICAL.find((t) => t.key === key)!.text;
  const all = ABOUT_TECHNICAL.map((t) => t.text).join("\n");
  const missing = (names: Iterable<string>, text: string) => [...names].filter((n) => !new RegExp(`\\b${n}\\b`).test(text));
  const migrations = readdirSync(`${ROOT}supabase/migrations`).filter((f) => f.endsWith(".sql")).sort();

  it("keys are tech:<section>, unique, and can't collide with the other edit keys", () => {
    const keys = ABOUT_TECHNICAL.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k).toMatch(/^tech:[a-z]+$/);
    expect(maxFor("tech:undo")).toBe(TECH_MAX);
    expect(maxFor("runs")).toBe(ABOUT_MAX);
  });

  it("names every Claude connector tool (describe a new one in tech:connector)", () => {
    expect(missing(CONNECTOR_TOOLS.map((t) => t.name), section("tech:connector"))).toEqual([]);
  });

  it("names every chat tool (describe a new one in tech:chat)", () => {
    expect(missing([...Object.keys(TOOLS), "no_match"], section("tech:chat"))).toEqual([]);
  });

  it("names every model the app calls", () => {
    expect(missing(new Set([MODEL, TUTOR_MODEL, ARCHITECT_MODEL, ...Object.values(DEFAULT_MODELS)]), section("tech:chat"))).toEqual([]);
  });

  it("names every cron job still scheduled (describe a new one in tech:jobs)", () => {
    const jobs = new Set<string>();
    for (const f of migrations) {
      const sql = read(`supabase/migrations/${f}`).replace(/--.*$/gm, "");
      for (const m of sql.matchAll(/cron\.(un)?schedule\('([\w-]+)'/g)) {
        if (m[1]) jobs.delete(m[2]);
        else jobs.add(m[2]);
      }
    }
    expect(jobs.size).toBeGreaterThan(5);
    expect(missing(jobs, section("tech:jobs"))).toEqual([]);
  });

  it("lists every table in the latest undoable_table() (tech:undo)", () => {
    const latest = migrations.filter((f) => read(`supabase/migrations/${f}`).includes("function public.undoable_table")).at(-1)!;
    const def = read(`supabase/migrations/${latest}`).split("function public.undoable_table")[1].split("$$;")[0];
    const tables = [...def.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
    expect(tables.length).toBeGreaterThan(30);
    expect(missing(tables, section("tech:undo"))).toEqual([]);
  });

  it("names every env var the code reads (names only, never values)", () => {
    const names = new Set(["ANTHROPIC_API_KEY"]); // read by the Anthropic SDK itself
    const walk = (dir: string) => {
      for (const e of readdirSync(`${ROOT}${dir}`, { withFileTypes: true })) {
        const p = `${dir}/${e.name}`;
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name)) for (const m of read(p).matchAll(/process\.env\.([A-Z0-9_]+)/g)) names.add(m[1]);
      }
    };
    for (const d of ["app", "lib", "utils"]) walk(d);
    for (const m of read("proxy.ts").matchAll(/process\.env\.([A-Z0-9_]+)/g)) names.add(m[1]);
    expect(names.size).toBeGreaterThan(15);
    expect(missing(names, all)).toEqual([]);
  });

  it("measures saved edits in UTF-8 bytes, under the table's 256 KB check", () => {
    expect(editsBytes({ runs: "é" })).toBe(JSON.stringify({ runs: "" }).length + 2);
    expect(EDITS_MAX_BYTES).toBeLessThan(262144);
  });

  it("copies as markdown sections in order, with the owner's edits", () => {
    const text = technicalText(technicalSections({ "tech:undo": "Mine." }));
    expect(text.startsWith("# TALOS: how it works\n\n## Architecture\n\n")).toBe(true);
    expect(text).toContain("## Undo\n\nMine.\n\n## ");
    expect(technicalSections({ "tech:undo": "Mine." }).find((s) => s.key === "tech:undo")!.edited).toBe(true);
  });

  it("saves a Technical edit up to its own cap", () => {
    expect(cleanEdits({ "tech:undo": "x".repeat(TECH_MAX + 50) })["tech:undo"]).toHaveLength(TECH_MAX);
  });

  it("combines General and Technical into one full context document", () => {
    const sections = aboutSections(new Set(["runs"]), []);
    const tech = technicalSections({ "tech:undo": "Mine." });
    const full = aboutAllText(sections, tech);
    expect(full).toContain(aboutText(sections));
    expect(full).toContain(technicalText(tech));
    expect(full.indexOf("General:")).toBeLessThan(full.indexOf("# TALOS: how it works"));
  });
});
