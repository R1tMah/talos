// The export registry (lib/exports) and Settings > Export (lib/exportAll.ts): every
// definition loads and formats, every screen's button names one and every one has a button,
// each tab's section is exactly what its own sheet copies, the combined document keeps list
// order, separators, Weight's Lifts add-on and the failed-tab rule, and no output changes.

import { readdirSync, readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExportGame } from "@/lib/chessExport";

type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, failing: new Set<string>(), owner: true }));

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    rpc: async (fn: string) => ({ data: fn === "is_owner" ? db.owner : [], error: null }),
    from(table: string) {
      const steps: [string, ...unknown[]][] = [];
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq", "is", "order", "gt", "limit", "range", "in", "abortSignal"]) b[m] = (...args: unknown[]) => (steps.push([m, ...args]), b);
      b.then = (ok: (v: unknown) => void) => {
        let rows = db.tables[table] ?? [];
        for (const [m, c, v] of steps) {
          if (m === "in") rows = rows.filter((r) => (v as string[]).includes(r[c as string] as string));
          if (m === "eq") rows = rows.filter((r) => r[c as string] === v);
          if (m === "is" && v === null) rows = rows.filter((r) => r[c as string] == null);
          if (m === "gt") rows = rows.filter((r) => String(r[c as string]) > String(v));
        }
        for (const [m, a, z] of steps) {
          if (m === "limit") rows = rows.slice(0, a as number);
          if (m === "range") rows = rows.slice(a as number, (z as number) + 1);
        }
        ok(db.failing.has(table) ? { data: null, error: { message: "boom" } } : { data: rows, error: null });
      };
      return b;
    },
  }),
}));


const { assembleExport, combineExports, loadSection, planExport } = await import("@/lib/exportAll");
const { customJournalExport } = await import("@/lib/customJournalExport");
const { EXPORTS } = await import("@/lib/exports");
type ExportKey = import("@/lib/exports").ExportKey;
const { copyText, toCsv, toMarkdown } = await import("@/lib/exportTab");
const { FEATURES } = await import("@/lib/features/Feature");
const { tabLabel } = await import("@/lib/tabs");


const at = (d: string) => `${d}T14:30:00Z`;
const note = (id: string, kind: string, d: string, body: string) => ({ id, kind, logical_date: d, created_at: at(d), body, deleted_at: null });

function seed() {
  db.owner = true;
  db.failing = new Set();
  db.tables = {
    weights: [
      { id: "w2", logical_date: "2026-03-24", created_at: at("2026-03-24"), weight_lb: 194.8, note: null, deleted_at: null },
      { id: "w1", logical_date: "2026-03-23", created_at: at("2026-03-23"), weight_lb: 195.1, note: "after trip", deleted_at: null },
    ],
    weekly_weights: [{ week_start: "2026-03-23", avg_lb: 194.95, n: 2 }],
    phases: [{ id: "p1", start_date: "2026-03-01", end_date: null, name: "Cut", calorie_target: 2200, protein_target_g: 180, description: "Cutting at 2200", deleted_at: null }],
    breaks: [{ id: "b1", start_date: "2026-03-25", end_date: "2026-03-27", label: "Boston", deleted_at: null }],
    notes: [
      note("n1", "weight", "2026-03-24", "Felt flat"),
      note("n2", "content", "2026-03-20", "Video idea | with a pipe"),
      note("n3", "journal", "2026-03-21", "Shipped exports"),
      note("n4", "personal", "2026-03-22", "Long walk\n---\nsecond part"),
      note("n5", "talos", "2026-03-22", "Combined export"),
      note("n6", "sysdesign", "2026-03-19", "Design a cache"),
      note("n7", "aiassisted", "2026-03-18", "Paired on a parser"),
    ],
    workout_log: [
      { logical_date: "2026-03-23", started: at("2026-03-23"), duration: "1h", workout_name: "Push", exercise: "Bench", set_order: 1, weight: 185, reps: 5, distance: null, seconds: null, rpe: 8, notes: null, deleted_at: null },
    ],
    food_log: [{ logical_date: "2026-03-23", created_at: at("2026-03-23"), description: "Eggs", calories: 210, protein_g: 18, amount: 3, unit: "egg", source: "chat", deleted_at: null }],
    leetcode_log: [{ logical_date: "2026-03-23", created_at: at("2026-03-23"), title: "Two Sum", difficulty: "Easy", result: "solved", minutes: 12, topic: "hash", hints: null, redo: true, inferred: false, notes: "Used a map", deleted_at: null }],
    callbacks: [
      { id: "cb2", logical_date: "2026-03-26", created_at: at("2026-03-23"), company: "City Library", kind: "Recruiter screen", outcome: null, score: null, debrief: null, deleted_at: null },
      { id: "cb1", logical_date: "2026-03-22", created_at: at("2026-03-22"), company: "Acme", kind: "Interview", outcome: null, score: 4, debrief: "Went well", deleted_at: null },
    ],
    interview_events: [{
      id: "ie2", callback_id: "cb2", status: "canceled", starts_at: "2026-03-26T15:00:00Z", time_zone: "America/New_York", duration_minutes: 30, round_label: "Round 1",
      meeting_details: "Phone", contact_details: "Ana", prep_notes: "Read the job post", reminder_id: null, opportunity_id: null, created_at: at("2026-03-23"), deleted_at: null,
    }],
    interview_event_changes: [
      { id: "ch1", event_id: "ie2", callback_id: "cb2", change: "scheduled", from_date: null, from_starts_at: null, from_time_zone: null, to_date: "2026-03-25", to_starts_at: "2026-03-25T14:00:00Z", to_time_zone: "America/New_York", note: null, created_at: at("2026-03-23"), deleted_at: null },
      { id: "ch2", event_id: "ie2", callback_id: "cb2", change: "rescheduled", from_date: "2026-03-25", from_starts_at: "2026-03-25T14:00:00Z", from_time_zone: "America/New_York", to_date: "2026-03-26", to_starts_at: "2026-03-26T15:00:00Z", to_time_zone: "America/New_York", note: "They asked to move it", created_at: at("2026-03-24"), deleted_at: null },
      { id: "ch3", event_id: "ie2", callback_id: "cb2", change: "canceled", from_date: null, from_starts_at: null, from_time_zone: null, to_date: null, to_starts_at: null, to_time_zone: null, note: null, created_at: at("2026-03-25"), deleted_at: null },
    ],
    applications: [
      { id: "a2", applied_date: "2026-03-21", created_at: at("2026-03-21"), company: "Beta", position: "SWE", status: "Applied", resume_name: null, job_description: "Build things", deleted_at: null },
      { id: "a1", applied_date: "2026-03-20", created_at: at("2026-03-20"), company: "Acme", position: "SWE Intern", status: "Interview", resume_name: "base", job_description: null, deleted_at: null },
    ],
    prep_activity_types: [
      { id: "pt1", name: "Role research", deleted_at: null },
      { id: "pt2", name: "Portfolio work", deleted_at: null },
    ],
    prep_entries: [
      { id: "pe1", logical_date: "2026-03-21", created_at: at("2026-03-21"), activity_type_id: "pt1", duration_minutes: 30, quantity: null, unit: null, notes: "Read the library's annual report", resources: "https://example.org/report", opportunity_id: null, deleted_at: null },
      { id: "pe2", logical_date: "2026-03-23", created_at: at("2026-03-23"), activity_type_id: "pt2", duration_minutes: null, quantity: 1, unit: "piece", notes: null, resources: null, opportunity_id: "a1", deleted_at: null },
    ],
    opportunities_v1: [{ id: "a1", organization: "Acme", role: "SWE Intern", application_id: "a1", to_apply_id: null }],
    runs: [{ id: "r1", logical_date: "2026-03-22", created_at: at("2026-03-22"), distance_mi: 3.1, duration_sec: 1550, calories_est: 320, weight_lb_used: 195, note: "easy", deleted_at: null }],
    finance_transactions: [{ id: "t1", logical_date: "2026-03-22", created_at: at("2026-03-22"), amount: -12.5, description: "Lunch", category: "Food", note: null, pending: false, plaid_item: null, deleted_at: null }],
    checking_balances: [],
    vanguard_holdings: [],
    seasons: [{ id: "s1", position: 1, name: "Spring", plan: "Get strong", starts_on: "2026-03-01", ends_on: null, deleted_at: null }],
    season_notes: [{ id: "sn1", season_id: "s1", noted_on: "2026-03-15", label: null, body: "Halfway", position: 1, deleted_at: null }],
    chess_notes: [{ game_url: "https://www.chess.com/game/live/2", body: "Hung the queen", deleted_at: null }],
    contacts: [
      { id: "c2", name: "Zoë Park", organization: null, role: null, kind: "referral", email: null, phone: null, link: null, notes: null, reminder_id: null, archived_at: at("2026-03-20"), deleted_at: null, created_at: at("2026-03-10"), updated_at: at("2026-03-20") },
      { id: "c1", name: "Sam Rivera", organization: "Acme", role: "Talent partner", kind: "recruiter", email: "sam@acme.test", phone: "+1 555 0100", link: "linkedin.com/in/sam", notes: "Met at the fair | likes mornings", reminder_id: "rem1", archived_at: null, deleted_at: null, created_at: at("2026-03-01"), updated_at: at("2026-03-01") },
      { id: "c3", name: "Removed Person", organization: null, role: null, kind: null, email: null, phone: null, link: null, notes: null, reminder_id: null, archived_at: null, deleted_at: at("2026-03-02"), created_at: at("2026-03-01"), updated_at: at("2026-03-02") },
    ],
    contact_interactions: [
      { id: "ci2", contact_id: "c1", occurred_on: "2026-03-18", kind: "coffee_chat", summary: "Team is hiring in May", opportunity_id: null, created_at: at("2026-03-18"), deleted_at: null },
      { id: "ci1", contact_id: "c1", occurred_on: "2026-03-12", kind: "message_sent", summary: null, opportunity_id: null, created_at: at("2026-03-12"), deleted_at: null },
      { id: "ci3", contact_id: "c1", occurred_on: "2026-03-25", kind: "call", summary: "removed", opportunity_id: null, created_at: at("2026-03-25"), deleted_at: at("2026-03-25") },
    ],
    contact_opportunities: [],
    reminders: [{ id: "rem1", body: "Send thank-you note", due_date: "2026-03-28", done_at: null, deleted_at: null }],
    beta_candidates: [{ id: "bc1", created_at: at("2026-03-22"), updated_at: at("2026-03-22"), name: "Alex Chen", contact: "alex@example.com", notes: "Consistent tracker", updates: "Invited via iOS", feedback: "Loved chat logging", status: "candidate", account_email: "alex@example.com", status_changed_at: null, deleted_at: null }],
    beta_candidate_entries: [
      { id: "be2", candidate_id: "bc1", kind: "feedback", body: "Wants bigger text", noted_on: "2026-03-25", date_approx: false, created_at: at("2026-03-25"), deleted_at: null },
      { id: "be1", candidate_id: "bc1", kind: "feedback", body: "Loved chat logging", noted_on: "2026-03-22", date_approx: true, created_at: at("2026-03-26"), deleted_at: null },
    ],
  };
  // /api/chess/export: January's game and one of December's are on or after
  // CHESS_EXPORT_FROM (2026-12-02); the Dec 1 game and November's are before it. Each
  // game's moves only with pgn=1.
  const ends: Record<number, number> = { 1: 1_795_176_000, 2: 1_796_385_600, 3: 1_796_148_000, 4: 1_799_150_400 };
  const monthGames: Record<string, number[]> = { "2027/01": [4], "2026/12": [2, 3], "2026/11": [1] };
  const game = (n: number, pgn: boolean): ExportGame => ({
    url: `https://www.chess.com/game/live/${n}`, end: ends[n], timeClass: "blitz", rules: "chess", control: "180", rated: true,
    color: "white", result: "win", how: "resigned", rating: 1800 + n, opp: "someone", oppRating: 1790, eco: "B20", opening: "Sicilian Defense",
    accuracy: null, moves: 30, ...(pgn ? { pgn: "1. e4 c5 1-0" } : {}),
  });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const u = new URL(url, "http://localhost");
    const month = u.searchParams.get("month");
    const pgn = u.searchParams.get("pgn") === "1";
    if (!month) return Response.json({ ratings: [{ label: "Blitz", rating: 1802, best: null }], months: Object.keys(monthGames) });
    if (db.failing.has(month)) return Response.json({ error: "Couldn't reach chess.com" }, { status: 502 });
    if (month === "2026/11") throw new Error("a month before CHESS_EXPORT_FROM was read");
    return Response.json({ games: monthGames[month].map((n) => game(n, pgn)) });
  }));
}

beforeEach(seed);


const entry = (k: ExportKey) => EXPORTS.find((e) => e.key === k)!;

/** What a tab's own sheet copies: its `text`, or its rows as markdown. */
const sheetCopy = async (k: ExportKey, option?: boolean) => {
  const l = await entry(k).load({ option });
  return copyText(l.table, l.text);
};

/** The tabs a screen has an Export button for. */
function buttons() {
  const src = execSync("grep -rhoE '<ExportButton tab=[^ ]+' app components").toString();
  const tabs = new Set([...src.matchAll(/tab="(\w+)"/g)].map((m) => m[1]));
  // Notepad's button is tab={kind}: each NotepadScreen names its kind, and JournalScreen's is its journal.
  const kinds = execSync(`grep -rhoE 'NotepadScreen kind="[a-z]+"' app components`).toString();
  for (const m of kinds.matchAll(/kind="(\w+)"/g)) tabs.add(m[1]);
  if (readFileSync("components/JournalScreen.tsx", "utf8").includes("kind={journal}")) tabs.add("personal");
  return tabs;
}

describe("the registry", () => {
  it("lists every definition in lib/exports, once each", async () => {
    const files = readdirSync("lib/exports").filter((f) => readFileSync(`lib/exports/${f}`, "utf8").includes("defineExport({"));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const mod = await import(`@/lib/exports/${f.replace(/\.ts$/, "")}`);
      const defs = Object.values(mod);
      expect(defs, f).toHaveLength(1);
      expect(EXPORTS, `${f} isn't listed in lib/exports/index.ts`).toContain(defs[0]);
      expect(f, "each definition's file is named after its key").toBe(`${(defs[0] as { key: string }).key}.ts`);
    }
    expect(files).toHaveLength(EXPORTS.length);
    expect(new Set(EXPORTS.map((e) => e.key)).size).toBe(EXPORTS.length);
  });

  it("every Export button names a definition, and every definition has a button or says why not", () => {
    const tabs = buttons();
    const keys = EXPORTS.map((e) => e.key as string);
    for (const t of tabs) expect(keys, `<ExportButton tab="${t}">`).toContain(t);
    for (const e of EXPORTS) {
      if (e.settingsOnly) expect(tabs.has(e.key), `${e.key} is settingsOnly but has a button`).toBe(false);
      else expect(tabs.has(e.key), `no <ExportButton tab="${e.key}" /> on any screen`).toBe(true);
    }
  });

  it("an archivable tab is labelled as Tabs labels it, and an add-on is itself in the registry", () => {
    for (const e of EXPORTS) {
      // Personal's switch is Journals (Home's one card for every journal), but its export is Personal's entries alone.
      if (e.archive) expect(e.label, e.key).toBe(e.key === "personal" ? "Personal Journal" : tabLabel(e.archive));
      if (e.addon) expect(EXPORTS).toContain(e.addon);
      if (e.feature) expect(FEATURES).toContain(e.feature);
    }
  });

  for (const e of EXPORTS) {
    it(`${e.key} loads and formats`, async () => {
      for (const option of e.option ? [false, true] : [false]) {
        const { table, text } = await e.load({ option });
        expect(table.rows.length, `${e.key} option ${option}`).toBeGreaterThan(0);
        for (const r of table.rows) for (const c of table.columns) expect(typeof r[c.key], `${e.key}.${c.key}`).toBe("string");
        for (const out of [toMarkdown(table), toCsv(table), text ?? ""]) expect(out).not.toContain("undefined");
      }
    });
  }
});

describe("each tab's section", () => {
  for (const e of EXPORTS) {
    it(`${e.key} is exactly what the tab's own Copy gives`, async () => {
      const s = await loadSection(e, {});
      expect(s.count).toBeGreaterThan(0);
      expect(s.text).toBe(await sheetCopy(e.key));
    });
  }

  it("Weight with Lifts is Weight's Copy with the Lifts add-on switched on", async () => {
    const w = await entry("weight").load({});
    const lifts = (await entry("lifts").load({})).table;
    const s = await loadSection(entry("weight"), { withAddon: true });
    expect(s.text).toBe(copyText(w.table, w.text, lifts));
    expect(s.text).toContain("3/23: 195.1 (after trip)");
    expect(s.text).toContain("| 2026-03-23 | Push | Bench |");
    expect(s.count).toBe(w.table.rows.length + 1);
  });

  it("Applications with job descriptions is the sheet's option text, and only it reads them", async () => {
    const s = await loadSection(entry("applications"), { option: true });
    expect(s.text).toBe(await sheetCopy("applications", true));
    expect(s.text).toContain("Build things");
    expect((await loadSection(entry("applications"), {})).text).not.toContain("Build things");
  });

  it("Chess is every game since CHESS_EXPORT_FROM with notes, and with PGN the sheet's option text", async () => {
    const s = await loadSection(entry("chess"), {});
    expect(s.count).toBe(2);
    expect(s.text).toContain("live/4");
    expect(s.text).not.toContain("live/3");
    expect(s.text).not.toContain("live/1");
    expect(s.text).toContain("Hung the queen");
    expect(s.text).not.toContain("1. e4 c5");
    const pgn = await loadSection(entry("chess"), { option: true });
    expect(pgn.text).toBe(await sheetCopy("chess", true));
    expect(pgn.text).toContain("1. e4 c5");
  });

  it("Chess reports how far it's got", async () => {
    const heard: string[] = [];
    await entry("chess").load({ progress: (t) => heard.push(t) });
    expect(heard).toEqual(["Reading chess.com…", "Loading January 2027, 1 of 2…", "Loading December 2026, 2 of 2…", "Loading notes…"]);
  });

  it("Chess reads every note, past a read's 1,000 rows", async () => {
    const note = db.tables.chess_notes[0];
    db.tables.chess_notes = [...Array.from({ length: 1000 }, (_, i) => ({ ...note, game_url: `https://www.chess.com/game/live/x${i}` })), note];
    expect((await loadSection(entry("chess"), {})).text).toContain("Hung the queen");
  });

  it("a Chess month that can't be read fails the section, naming the month", async () => {
    db.failing.add("2026/12");
    await expect(loadSection(entry("chess"), {})).rejects.toThrow("Couldn't load December 2026 from chess.com.");
    db.failing = new Set(["chess_notes"]);
    await expect(loadSection(entry("chess"), {})).rejects.toThrow("Couldn't load your notes on games.");
  });

  it("custom journals export newest first, throw on failure, and combine cleanly", async () => {
    const customId = "99999999-9999-4999-8999-999999999999";
    db.tables.notes.push({
      id: "nc1", kind: "custom", journal_id: customId, logical_date: "2026-03-23", created_at: at("2026-03-23"), body: "Grateful for tea", deleted_at: null,
    });
    const def = customJournalExport({ id: customId, name: "Gratitude" });
    const loaded = await def.load({});
    expect(loaded.table.title).toBe("Gratitude");
    expect(loaded.table.rows).toHaveLength(1);
    expect(loaded.table.rows[0].text).toBe("Grateful for tea");

    const jobs = planExport(new Set([def.key]), new Set(), [...EXPORTS, def]);
    const sec = await loadSection(jobs[0].entry, jobs[0].options);
    const doc = assembleExport(jobs, { [jobs[0].id]: sec }, "2026-12-08");
    expect(doc.status === "ready" && doc.text).toContain("Grateful for tea");

    db.failing.add("notes");
    await expect(def.load({})).rejects.toThrow();
  });

  it("exports accessible filing categories once and preserves the original entry", async () => {
    db.owner = false;
    db.tables.journals = [{ id: "custom-id", name: "Notebook", deleted_at: null }];
    db.tables.notes.push(
      { ...note("filed", "custom", "2026-03-23", "  **Unchanged**\n"), journal_id: "custom-id", title: "Title" },
      { ...note("hidden", "custom", "2026-03-23", "Hidden category"), journal_id: "deleted-id" },
      note("unfiled", "uncategorized", "2026-03-24", "Unfiled"),
    );
    const { table } = await entry("journals").load({});
    expect(table.rows.map((row) => row.category).sort()).toEqual(["Notebook", "Personal", "Uncategorized"]);
    expect(table.rows.find((row) => row.category === "Notebook")).toMatchObject({
      title: "Title", text: "  **Unchanged**\n", created: at("2026-03-23"),
    });

    const custom = customJournalExport({ id: "custom-id", name: "Notebook" });
    const jobs = planExport(new Set(["journals", "personal", custom.key]), new Set(), [...EXPORTS, custom]);
    expect(jobs.map((job) => job.id)).toEqual(["journals"]);
  });

  it("a failed read rejects instead of giving an empty section", async () => {
    db.failing.add("runs");
    await expect(loadSection(entry("runs"), {})).rejects.toThrow();
    db.failing = new Set(["workout_log"]);
    await expect(loadSection(entry("weight"), { withAddon: true })).rejects.toThrow();
    await expect(loadSection(entry("weight"), {})).resolves.toBeTruthy();
    db.failing = new Set(["applications"]);
    await expect(entry("applications").load({ option: true })).rejects.toThrow();
  });
});

describe("planExport", () => {
  it("follows the list, not the order tabs were picked", () => {
    const jobs = planExport(new Set<ExportKey>(["talos", "callbacks", "nutrition"]), new Set());
    expect(jobs.map((j) => j.entry.key)).toEqual(["nutrition", "callbacks", "talos"]);
  });

  it("puts Lifts into Weight's section when both are picked, and on its own otherwise", () => {
    const both = planExport(new Set<ExportKey>(["lifts", "weight"]), new Set());
    expect(both.map((j) => [j.id, j.label, j.options.withAddon])).toEqual([["weight+lifts", "Weight and Lifts", true]]);
    expect(planExport(new Set<ExportKey>(["lifts"]), new Set()).map((j) => j.id)).toEqual(["lifts"]);
    expect(planExport(new Set<ExportKey>(["weight"]), new Set())[0].options.withAddon).toBe(false);
  });

  it("only Applications takes its option, and only when switched on", () => {
    expect(planExport(new Set<ExportKey>(["applications"]), new Set())[0].options.option).toBe(false);
    const on = planExport(new Set<ExportKey>(["applications", "runs"]), new Set<ExportKey>(["applications", "runs"]));
    expect(on.map((j) => [j.id, j.options.option])).toEqual([["runs", false], ["applications+option", true]]);
  });
});

describe("the combined document", () => {
  const jobs = planExport(new Set<ExportKey>(["weight", "lifts", "applications", "callbacks"]), new Set());
  const results = {
    "weight+lifts": { text: "WEIGHT\n", count: 3 },
    applications: { text: "# Applications, 2 entries", count: 2 },
    callbacks: { text: "# Callbacks, 1 entries", count: 1 },
  };

  it("has a top line, then each section between rules with its ordering note", () => {
    const doc = assembleExport(jobs, results, "2026-12-08");
    expect(doc).toEqual({
      status: "ready",
      entries: 6,
      sections: 3,
      text: [
        "TALOS export, 2026-12-08, 4 tabs: Weight and Lifts, Applications, Callbacks",
        "---", "_Weight and Lifts, oldest first._", "WEIGHT\n",
        "---", "_Applications, newest first._", "# Applications, 2 entries",
        "---", "_Callbacks, newest first._", "# Callbacks, 1 entries",
      ].join("\n\n") + "\n",
    });
  });

  it("contains each picked tab's own export, in list order", async () => {
    const picked = planExport(new Set<ExportKey>(["talos", "weight", "lifts", "applications", "longterm"]), new Set());
    const loaded = Object.fromEntries(await Promise.all(picked.map(async (j) => [j.id, await loadSection(j.entry, j.options)] as const)));
    const doc = assembleExport(picked, loaded, "2026-12-08");
    if (doc.status !== "ready") throw new Error(doc.status);
    let from = 0;
    for (const j of picked) {
      const i = doc.text.indexOf(loaded[j.id].text.trimEnd(), from);
      expect(i, j.id).toBeGreaterThan(from);
      from = i;
    }
  });

  it("waits while any section is loading", () => {
    expect(assembleExport(jobs, { ...results, callbacks: "loading" }, "d")).toEqual({ status: "loading", done: 2, total: 3 });
    expect(assembleExport(jobs, { applications: results.applications }, "d")).toEqual({ status: "loading", done: 1, total: 3 });
  });

  it("names the tabs that failed and gives no document until the owner leaves them out", () => {
    const failing = { ...results, applications: "failed" as const };
    const doc = assembleExport(jobs, failing, "d");
    expect(doc.status).toBe("failed");
    expect(doc.status === "failed" && doc.failed.map((j) => j.label)).toEqual(["Applications"]);

    const without = assembleExport(jobs, failing, "d", new Set(["applications"]));
    expect(without.status === "ready" && without.text).toBe(
      combineExports("d", 3, [
        { label: "Weight and Lifts", order: "oldest first", text: "WEIGHT\n" },
        { label: "Callbacks", order: "newest first", text: "# Callbacks, 1 entries" },
      ]),
    );
    // Leaving out one failure doesn't let a different one through.
    expect(assembleExport(jobs, { ...failing, callbacks: "failed" }, "d", new Set(["applications"])).status).toBe("failed");
  });

  it("says 1 tab", () => {
    expect(combineExports("d", 1, [{ label: "Runs", order: "newest first", text: "# Runs" }])).toBe("TALOS export, d, 1 tab: Runs\n\n---\n\n_Runs, newest first._\n\n# Runs\n");
  });
});

// Every export's output, captured before the registry refactor: Copy and CSV per tab, each
// option and add-on, and the whole Settings document. A change here is a change to what the
// owner gets, so it should be on purpose.
describe("output snapshot", () => {
  const tz = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = "America/New_York";
  });
  afterAll(() => {
    process.env.TZ = tz;
  });

  for (const e of EXPORTS) {
    it(`${e.key}`, async () => {
      const l = await e.load({});
      expect(copyText(l.table, l.text)).toMatchSnapshot("copy");
      expect(toCsv(l.table)).toMatchSnapshot("csv");
    });
  }

  it("options and add-ons", async () => {
    const jd = await entry("applications").load({ option: true });
    expect(copyText(jd.table, jd.text)).toMatchSnapshot("applications with job descriptions, copy");
    expect(toCsv(jd.table)).toMatchSnapshot("applications with job descriptions, csv");
    const pgn = await entry("chess").load({ option: true });
    expect(copyText(pgn.table, pgn.text)).toMatchSnapshot("chess with PGN, copy");
    expect(toCsv(pgn.table)).toMatchSnapshot("chess with PGN, csv");
    expect((await loadSection(entry("weight"), { withAddon: true })).text).toMatchSnapshot("weight with lifts, copy");
  });

  it("the Settings document", async () => {
    const all = new Set(EXPORTS.map((e) => e.key));
    for (const options of [new Set<ExportKey>(), all]) {
      const jobs = planExport(all, options);
      const loaded = Object.fromEntries(await Promise.all(jobs.map(async (j) => [j.id, await loadSection(j.entry, j.options)] as const)));
      const doc = assembleExport(jobs, loaded, "2026-12-08");
      expect(doc).toMatchSnapshot(options.size ? "every option on" : "options off");
    }
  });
});
