import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { draftFromAnswers, draftFromOneShot, fromCheck, needsModel, spendingText, toolsFor, type Extraction } from "@/lib/agent/eod";
import { TOOLS } from "@/lib/agent/tools";
import type { Db } from "@/lib/agent/tools/Db";
import { DEFAULT_EOD_FROM_HOUR, DEFAULT_PROMPT, EOD_FROM_HOURS, EOD_TARGETS, eodCommand, isCancel, isEodFromHour, isEodTime, isSkip, isToolTarget, type EodTarget } from "@/lib/eod";

const none: Extraction = { work_journal: null, personal_journal: null, content_idea: null, talos_idea: null, spending: [] };

describe("EOD: the chat command", () => {
  it("starts the questions on a bare EOD", () => {
    for (const t of ["EOD", "eod", " Eod. ", "end of day", "End of the day!"]) expect(eodCommand(t)).toEqual({ kind: "start" });
  });

  it("takes a whole paragraph after EOD as a one-shot", () => {
    expect(eodCommand("EOD: Shipped auth, feeling tired, spent 12 on lunch")).toEqual({
      kind: "oneShot", text: "Shipped auth, feeling tired, spent 12 on lunch",
    });
    expect(eodCommand("eod - shipped the auth fix today")).toEqual({ kind: "oneShot", text: "shipped the auth fix today" });
    expect(eodCommand("EOD shipped the auth fix today")).toEqual({ kind: "oneShot", text: "shipped the auth fix today" });
  });

  it("leaves ordinary messages alone", () => {
    expect(eodCommand("eod: ok")).toBeNull(); // too short to be a day
    expect(eodCommand("eodometer reading")).toBeNull();
    expect(eodCommand("ate eggs")).toBeNull();
    expect(eodCommand("the EOD sync went long")).toBeNull();
  });

  it("knows skip and stop answers", () => {
    for (const t of ["skip", "no", "Nothing.", "none", "n/a", "-", "nothing today"]) expect(isSkip(t)).toBe(true);
    for (const t of ["no spending was fun", "skipped lunch", "12 sandwich"]) expect(isSkip(t)).toBe(false);
    for (const t of ["cancel", "Stop.", "never mind"]) expect(isCancel(t)).toBe(true);
    expect(isCancel("stop at the store")).toBe(false);
  });
});

describe("EOD: interview answers", () => {
  it("saves journal answers exactly as typed, with no model call", () => {
    const answers = [
      { target: "journal" as const, text: "Shipped the auth fix  " },
      { target: "personal" as const, text: "tired, but good" },
    ];
    expect(needsModel(answers)).toBe(false);
    expect(draftFromAnswers(answers, null)).toEqual({
      notes: [{ kind: "journal", body: "Shipped the auth fix" }, { kind: "personal", body: "tired, but good" }],
      spending: [], answers: [], unclear: [],
    });
  });

  it("keeps own-log answers under the stored wording of their question", () => {
    const prompts = new Map([["q1", "How did I sleep?"]]);
    const d = draftFromAnswers([
      { target: "custom", text: " 7 hours, woke up once ", questionId: "q1" },
      { target: "custom", text: "skip", questionId: "q1" },
      { target: "custom", text: "orphan answer", questionId: "gone" },
    ], null, prompts);
    expect(d.answers).toEqual([{ questionId: "q1", prompt: "How did I sleep?", body: "7 hours, woke up once" }]);
    expect(d.notes).toEqual([]);
    expect(d.unclear).toHaveLength(1);
    expect(needsModel([{ target: "custom", text: "$12 lunch", questionId: "q1" }])).toBe(false);
  });

  it("drops skipped answers", () => {
    const d = draftFromAnswers([{ target: "journal", text: "skip" }, { target: "spending", text: "none" }], null);
    expect(d.notes).toEqual([]);
    expect(d.spending).toEqual([]);
    expect(needsModel([{ target: "spending", text: "nothing" }])).toBe(false);
  });

  it("keeps purchases only with an amount and words the owner typed", () => {
    const answers = [{ target: "spending" as const, text: "$12 for a sandwich, 4.50 coffee" }];
    expect(needsModel(answers)).toBe(true);
    expect(spendingText(answers)).toBe("$12 for a sandwich, 4.50 coffee");
    const ex: Extraction = {
      ...none,
      spending: [
        { amount: 12, what: "sandwich", category: "Food & drink" },
        { amount: 4.5, what: "coffee", category: "Not a category" },
        { amount: 30, what: "sandwich", category: "Food & drink" }, // amount never typed
        { amount: 9, what: "burrito bowl", category: "Food & drink" }, // words never typed
        { amount: null, what: "coffee", category: "Food & drink" },
      ],
    };
    expect(draftFromAnswers(answers, ex).spending).toEqual([
      { amount: 12, what: "sandwich", category: "Food & drink" },
      { amount: 4.5, what: "coffee", category: "Other" },
    ]);
  });

  it("says so when a spending answer has no usable amount", () => {
    const d = draftFromAnswers([{ target: "spending", text: "a sandwich" }], { ...none, spending: [{ amount: null, what: "sandwich", category: "Food & drink" }] });
    expect(d.spending).toEqual([]);
    expect(d.unclear[0]).toMatch(/couldn't find an amount/i);
  });

  it("survives the model being unreachable", () => {
    const d = draftFromAnswers([{ target: "journal", text: "shipped" }, { target: "spending", text: "$5 tea" }], null);
    expect(d.notes).toHaveLength(1);
    expect(d.spending).toEqual([]);
    expect(d.unclear).toHaveLength(1);
  });
});

describe("EOD: one-shot messages", () => {
  const text = "Shipped auth, feeling tired, spent 12 on lunch";
  const all = new Set<EodTarget>(["journal", "personal", "content", "talos", "spending"]);
  const ex: Extraction = {
    ...none,
    work_journal: "shipped auth", // case differs: the owner's own casing is kept
    personal_journal: "feeling tired",
    talos_idea: "add dark mode", // never written: dropped
    spending: [{ amount: 12, what: "lunch", category: "Food & drink" }],
  };

  it("keeps only spans and amounts from the message", () => {
    expect(draftFromOneShot(text, ex, all)).toEqual({
      notes: [{ kind: "journal", body: "Shipped auth" }, { kind: "personal", body: "feeling tired" }],
      spending: [{ amount: 12, what: "lunch", category: "Food & drink" }],
      answers: [], unclear: [],
    });
  });

  it("keeps only what the questions ask about", () => {
    const d = draftFromOneShot(text, ex, new Set<EodTarget>(["journal"]));
    expect(d.notes).toEqual([{ kind: "journal", body: "Shipped auth" }]);
    expect(d.spending).toEqual([]);
  });

  it("says so when nothing could be sorted", () => {
    expect(draftFromOneShot(text, null, all).unclear).toHaveLength(1);
  });
});

describe("EOD: the button's start hour", () => {
  const at = (h: number, m = 0) => new Date(2026, 10, 6, h, m);
  it("shows from 10 PM until the 4 AM day change by default", () => {
    expect(isEodTime(at(21, 59))).toBe(false);
    expect(isEodTime(at(22, 0))).toBe(true);
    expect(isEodTime(at(23, 30))).toBe(true);
    expect(isEodTime(at(1, 15))).toBe(true);
    expect(isEodTime(at(3, 59))).toBe(true);
    expect(isEodTime(at(4, 0))).toBe(false);
    expect(isEodTime(at(13, 0))).toBe(false);
  });

  it("starts at the owner's hour instead, and still ends at 4 AM", () => {
    expect(isEodTime(at(18, 59), 19)).toBe(false);
    expect(isEodTime(at(19, 0), 19)).toBe(true);
    expect(isEodTime(at(21, 0), 19)).toBe(true);
    expect(isEodTime(at(3, 59), 19)).toBe(true);
    expect(isEodTime(at(4, 0), 19)).toBe(false);
    expect(isEodTime(at(22, 30), 23)).toBe(false);
    expect(isEodTime(at(23, 0), 23)).toBe(true);
    expect(isEodTime(at(17, 0), 17)).toBe(true);
    expect(isEodTime(at(16, 59), 17)).toBe(false);
  });

  it("offers whole hours from 5 PM to 11 PM, the same range the database allows, with 10 PM among them", () => {
    expect(EOD_FROM_HOURS).toEqual([17, 18, 19, 20, 21, 22, 23]);
    expect(EOD_FROM_HOURS).toContain(DEFAULT_EOD_FROM_HOUR);
    for (const h of EOD_FROM_HOURS) expect(isEodFromHour(h)).toBe(true);
    for (const bad of [16, 24, 0, 3, 21.5, "21", null, undefined, NaN]) expect(isEodFromHour(bad)).toBe(false);
  });

  it("the migration's check and update_settings use the same range", async () => {
    const { readFileSync } = await import("node:fs");
    const sql = readFileSync(new URL("../../supabase/migrations/20261208170000_eod_from_hour.sql", import.meta.url), "utf8");
    const lo = Math.min(...EOD_FROM_HOURS);
    const hi = Math.max(...EOD_FROM_HOURS);
    expect(sql.match(/eod_from_hour between \d+ and \d+/g)).toEqual([`eod_from_hour between ${lo} and ${hi}`]);
    expect(sql.match(/v_hour::numeric between \d+ and \d+/g)).toEqual([`v_hour::numeric between ${lo} and ${hi}`]);
    expect(sql).toContain(`default ${DEFAULT_EOD_FROM_HOUR}`);
  });
});

describe("EOD: ticking reminders", () => {
  const fill = TOOLS.save_eod.fill!;
  const stored = { date: "2026-11-06", notes: [], spending: [], reminders: [{ id: "a", body: "Call mom", due: "2026-11-06" }, { id: "b", body: "Pay rent", due: null }] };

  it("marks only reminders the card offered", () => {
    expect(fill(stored, { done: "a,zzz, b ,a" })).toMatchObject({ done: ["a", "b"] });
  });

  it("marks none when nothing was ticked", () => {
    expect(fill(stored, { done: "" })).toMatchObject({ done: [] });
    expect(fill(stored, {})).toMatchObject({ done: [] });
  });
});

describe("EOD: questions about any tab", () => {
  it("every target has a starter question, and the database accepts every target", () => {
    for (const t of EOD_TARGETS) expect(DEFAULT_PROMPT[t.key].trim(), t.key).not.toBe("");
    const sql = readFileSync(new URL("../../supabase/migrations/20261113100000_eod_all_tabs.sql", import.meta.url), "utf8");
    for (const t of EOD_TARGETS) expect(sql, t.key).toContain(`'${t.key}'`);
  });

  it("journals, spending and own-log answers stay in EOD's own save; the rest use a tab's tools", () => {
    expect(["journal", "personal", "content", "talos", "spending", "custom"].some((t) => isToolTarget(t as EodTarget))).toBe(false);
    expect(isToolTarget("weight")).toBe(true);
    expect(isToolTarget("reminders")).toBe(true);
  });

  it("each tab answer may use only that tab's chat tools, and they all exist", () => {
    expect(toolsFor("weight")).toEqual(["log_weight"]);
    expect(toolsFor("runs")).toEqual(["log_run"]);
    expect(toolsFor("reminders")).toEqual(["add_reminder", "add_long_term_reminder"]);
    for (const t of EOD_TARGETS) if (isToolTarget(t.key)) for (const tool of toolsFor(t.key)) expect(TOOLS[tool], `${t.key}: ${tool}`).toBeDefined();
  });

  it("a tab answer isn't saved as a journal note", () => {
    const d = draftFromAnswers([{ target: "runs", text: "ran 3 miles in 27 min" }, { target: "journal", text: "shipped it" }], null);
    expect(d.notes).toEqual([{ kind: "journal", body: "shipped it" }]);
  });
});

describe("EOD: what a checked tab answer puts on the card", () => {
  const resolved = { miles: 3 };

  it("a ready write becomes an entry, shown with its fields", () => {
    const out = fromCheck("runs", "log_run", { status: "ready", resolved, fields: [["Distance", "3 mi"]], warnings: [] });
    expect(out.entry).toEqual({ tool: "log_run", resolved, card: { target: "runs", title: TOOLS.log_run.display, fields: [["Distance", "3 mi"]] } });
    expect(out.unclear).toBeUndefined();
  });

  it("a warning still saves, and says so", () => {
    const out = fromCheck("weight", "log_weight", { status: "ready", resolved, fields: [], warnings: ["That's 20 lb off your last weigh-in."] });
    expect(out.entry).toBeDefined();
    expect(out.unclear).toBe("Weight: That's 20 lb off your last weigh-in.");
  });

  it("anything that needs more is sent to Chat instead of guessed", () => {
    expect(fromCheck("runs", "log_run", { status: "missing", resolved, title: "Run", missing: [{ name: "time", label: "Time" }] }))
      .toEqual({ unclear: "Runs: Run needs time. Try adding the entry in Chat." });
    expect(fromCheck("nutrition", "log_saved_meal", { status: "ambiguous", options: [], title: "Which bowl?" }).unclear)
      .toBe("Food: Which bowl? Try adding the entry in Chat.");
    expect(fromCheck("leetcode", "log_leetcode", { status: "invalid", detail: "No problem named." })).toEqual({ unclear: "LeetCode: No problem named." });
  });
});

describe("EOD: Save EOD with tab entries", () => {
  const entry = { tool: "log_run", resolved: { miles: 3 } };
  // Nothing of EOD's own to save: the database is only asked whether this is the owner.
  const noDb = { rpc: async (fn: string) => (fn === "is_owner" ? { data: true, error: null } : { data: null, error: { message: fn } }) } as unknown as Db;

  it("only tab entries: hands each to its tool", async () => {
    const out = await TOOLS.save_eod.commit({ date: "2026-11-13", notes: [], spending: [], answers: [], done: [], entries: [entry] }, noDb);
    expect(out).toMatchObject({ status: "saved", label: "End of day: 1 entry", actionId: null, then: [entry] });
  });

  it("drops entries for tools that don't exist", async () => {
    const out = await TOOLS.save_eod.commit({ date: "2026-11-13", entries: [{ tool: "not_a_tool", resolved: {} }] }, noDb);
    expect(out.status).toBe("failed");
  });

  it("never silently commits an estimate inside Save EOD; routes it separately for confirmation", () => {
    const estResolved = { date: "2026-11-13", description: "turkey sandwich", calories_low: 420, calories_high: 540, protein_low: 24, protein_high: 32, price: null };
    const out = fromCheck("nutrition", "log_food_estimate", { status: "ready", resolved: estResolved, fields: [], warnings: [] });
    expect(out.entry).toBeUndefined();
    expect(out.estimate).toEqual(estResolved);
  });

  it("Save EOD drops any log_food_estimate entry as defense in depth", async () => {
    const out = await TOOLS.save_eod.commit(
      { date: "2026-11-13", entries: [{ tool: "log_food_estimate", resolved: { date: "2026-11-13", description: "turkey sandwich", calories_low: 420, calories_high: 540, protein_low: 24, protein_high: 32 } }] },
      noDb,
    );
    expect(out.status).toBe("failed");
  });

  it("with journals too: saves them in one transaction, then the tab entries", async () => {
    const db = {
      rpc: async (fn: string) => fn === "is_owner" ? { data: true, error: null } : fn === "private_journal_public_key"
        ? { data: null, error: null }
        : { data: { status: "saved", saved: [{ table: "notes", row: { kind: "journal", body: "shipped" }, action_id: "a1" }] }, error: null },
    } as unknown as Db;
    const out = await TOOLS.save_eod.commit({ date: "2026-11-13", notes: [{ kind: "journal", body: "shipped" }], entries: [entry] }, db);
    expect(out).toMatchObject({ status: "saved", label: "Work journal, Nov 13", actionId: "a1", then: [entry] });
  });
});
