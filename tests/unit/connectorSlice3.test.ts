// The connector's slice 3 (tmp/builders/connector-spec-v2.md): applications, callbacks,
// LeetCode and the redo queue, and the interview-day sheet with add_callback_note
// (the spec's sheet tests 1-7), against an in-memory model of the SQL functions they call:
// save_application / update_application (20261011174922_application_rpcs.sql),
// apply_application_reminder (20261126100000_resume_slice1.sql), log_callback
// (20261011175458_callbacks.sql), add_callback_update (20261113110000_callback_updates.sql),
// log_leetcode / set_leetcode_redo / lc_lookup / leetcode_counts and the redo_queue view
// (20261011032605_leetcode.sql), and undo_action (20261011183217_agent.sql). Soft delete
// only: the model has no delete.

import { describe, expect, it } from "vitest";
import { TOOLS } from "@/lib/agent/tools";
import { CONNECTOR_TOOLS } from "@/lib/connector/registry";
import { slice3Tools } from "@/lib/connector/slice3";
import type { ConnectorDb, Receipt, ToolOutcome } from "@/lib/connector/types";
import { UNDO_TABLES, undoLastTool } from "@/lib/connector/undo";
import { confirming, yes } from "../helpers/confirm";
import { ctxFor, fakeDb } from "../helpers/fakeDb";
import { ownerListRows } from "../helpers/ownerListRows";

type Row = Record<string, unknown>;

const TZ = "America/New_York";
/** 10:00 in New York on Nov 30: logical day 2026-11-30. */
const NOW = new Date("2026-11-30T15:00:00Z");
const TODAY = "2026-11-30";
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const tool = (name: string) => slice3Tools.find((t) => t.name === name)!;

/** An ilike pattern as PostgREST reads it: % is any run, otherwise exact, ignoring case. */
const ilike = (v: unknown, p: string) => {
  // \x is a literal x; an unescaped % is any run and _ any one character.
  // PostgREST also reads an unescaped * as %.
  const re = [...p.matchAll(/\\(.)|([%*])|(_)|(.)/gs)].map((m) =>
    m[2] ? ".*" : m[3] ? "." : (m[1] ?? m[4]).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("");
  return new RegExp(`^${re}$`, "is").test(String(v ?? ""));
};

function model(seed: Record<string, Row[]> = {}, { owner = true } = {}) {
  const tables: Record<string, Row[]> = {
    settings: [{ id: 1, timezone: TZ }], actions: [], applications: [], application_reminders: [], application_resumes: [],
    callbacks: [], callback_updates: [], leetcode_log: [], lc_catalog: [], mock_sessions: [], mock_answers: [], notes: [], watch_sources: [],
    future_letters: [], finance_transactions: [], application_statuses: ownerListRows("status"),
    ...copy(seed),
  };
  let n = 100;
  let tick = Date.parse("2026-11-30T14:00:00Z");
  const id = () => uuid(++n);
  const stamp = () => new Date((tick += 1000)).toISOString();
  const rpcs: { fn: string; args: Row }[] = [];
  const reads: { table: string; cols: string }[] = [];
  const live = (t: string) => tables[t].filter((r) => r.deleted_at == null);

  const log = (tool: string, table: string, rowId: string | null, before: Row | null, after: Row | null, reverts: string | null = null) => {
    const a = { id: id(), tool, table_name: table, row_id: rowId, before: before && copy(before), after: after && copy(after), undone_at: null, reverts, created_at: stamp() };
    tables.actions.push(a);
    return a;
  };
  const insert = (table: string, row: Row, tool: string) => {
    const r = { id: id(), created_at: stamp(), deleted_at: null, ...row };
    tables[table].push(r);
    const a = log(tool, table, String(r.id), null, r);
    return { status: "saved", row: copy(r), action_id: a.id };
  };
  const edit = (table: string, rowId: unknown, change: Row, tool: string) => {
    const r = tables[table].find((x) => x.id === rowId && x.deleted_at == null);
    if (!r) return { status: "not_found" };
    const before = copy(r);
    Object.assign(r, change);
    const a = log(tool, table, String(r.id), before, r);
    return { status: "saved", row: copy(r), action_id: a.id };
  };

  const openReminders = () =>
    live("application_reminders").filter((r) => !r.application_id || !live("applications").some((a) => a.id === r.application_id));
  const lcLookup = (title: unknown) => {
    const k = String(title).trim().toLowerCase();
    const exact = tables.lc_catalog.filter((c) => String(c.title).toLowerCase() === k);
    return exact.length ? exact : tables.lc_catalog.filter((c) => ((c.aliases as string[]) ?? []).includes(k));
  };
  const lcKey = (r: Row) => (r.catalog_id ? String(r.catalog_id) : String(r.title).toLowerCase());
  const redoQueue = () => {
    const latest = new Map<string, Row>();
    const order = [...live("leetcode_log")].sort((a, z) =>
      String(z.logical_date).localeCompare(String(a.logical_date)) || String(z.created_at).localeCompare(String(a.created_at)));
    for (const r of order) if (!latest.has(lcKey(r))) latest.set(lcKey(r), r);
    return [...latest.values()].filter((r) => r.redo).sort((a, z) =>
      String(a.logical_date).localeCompare(String(z.logical_date)) || String(a.created_at).localeCompare(String(z.created_at)));
  };
  const appFor = (company: unknown) => {
    const hits = live("applications").filter((a) => String(a.company).toLowerCase() === String(company).trim().toLowerCase());
    return hits.length === 1 ? hits[0].id : null;
  };

  const fns: Record<string, (a: Row) => unknown> = {
    is_owner: () => owner,
    save_application: (a) => insert("applications", {
      company: a.p_company, position: a.p_position, applied_date: a.p_applied_date, status: a.p_status, resume_name: a.p_resume_name ?? null, job_description: null,
    }, String(a.p_tool)),
    apply_application_reminder: (a) => {
      const rem = openReminders().find((r) => r.id === a.p_id);
      if (!rem) return { status: "not_found" };
      const out = insert("applications", {
        company: rem.company, position: rem.position, applied_date: a.p_date, status: "Applied", resume_name: a.p_resume_name || null, job_description: null,
      }, String(a.p_tool));
      rem.application_id = out.row.id;
      return out;
    },
    update_application: (a) => edit("applications", a.p_id, {
      company: a.p_company, position: a.p_position, applied_date: a.p_applied_date, status: a.p_status, resume_name: a.p_resume_name,
    }, String(a.p_tool)),
    log_callback: (a) => ({
      ...insert("callbacks", {
        logical_date: a.p_date, company: String(a.p_company).trim(), application_id: appFor(a.p_company), kind: a.p_kind,
        score: a.p_score ?? null, outcome: a.p_outcome ?? null, debrief: a.p_debrief ?? null,
      }, String(a.p_tool)),
      has_application: live("applications").some((x) => String(x.company).toLowerCase() === String(a.p_company).trim().toLowerCase()),
    }),
    add_callback_update: (a) => {
      if (!live("callbacks").some((c) => c.id === a.p_callback_id)) return { status: "not_found" };
      return insert("callback_updates", { callback_id: a.p_callback_id, parent_id: a.p_parent_id ?? null, body: a.p_body, edited_at: null }, String(a.p_tool));
    },
    lc_lookup: (a) => copy(lcLookup(a.p_title)),
    log_leetcode: (a) => {
      const hits = lcLookup(a.p_title);
      if (hits.length > 1) return { status: "ambiguous", candidates: copy(hits) };
      const c = hits[0];
      return insert("leetcode_log", {
        logical_date: a.p_date, title: c ? c.title : String(a.p_title).trim(), catalog_id: c?.id ?? null,
        difficulty: c ? c.difficulty : a.p_difficulty ?? null, topic: c ? c.topic : a.p_topic ?? null,
        inferred: !c && !!a.p_inferred && (a.p_difficulty != null || a.p_topic != null),
        minutes: a.p_minutes ?? null, hints: a.p_hints ?? null, result: a.p_result ?? null, redo: a.p_redo === true, notes: a.p_notes ?? null,
      }, String(a.p_tool));
    },
    set_leetcode_redo: (a) => edit("leetcode_log", a.p_id, { redo: a.p_redo }, String(a.p_tool)),
    leetcode_counts: (a) => {
      const r = live("leetcode_log").filter((x) => String(x.logical_date) >= String(a.p_from) && String(x.logical_date) <= String(a.p_to));
      const out = [
        { dimension: "attempts", key: "all", n: r.length },
        { dimension: "problems", key: "all", n: new Set(r.map(lcKey)).size },
        { dimension: "days", key: "all", n: new Set(r.map((x) => x.logical_date)).size },
      ];
      for (const dim of ["difficulty", "topic", "result"]) {
        const by = new Map<string, number>();
        for (const x of r) by.set(String(x[dim] ?? (dim === "result" ? "unstated" : "unknown")), (by.get(String(x[dim] ?? (dim === "result" ? "unstated" : "unknown"))) ?? 0) + 1);
        for (const [key, k] of by) out.push({ dimension: dim, key, n: k });
      }
      return out;
    },
    list_resume_files: (a) => live("application_resumes").filter((f) => f.application_id === a.p_application_id)
      .sort((x, z) => String(z.created_at).localeCompare(String(x.created_at))).map(copy),
    undo_action: (a) => {
      const act = tables.actions.find((x) => x.id === a.p_action_id && x.undone_at == null);
      if (!act) return { status: "not_found" };
      const table = String(act.table_name);
      const row = tables[table].find((r) => r.id === act.row_id)!;
      const cur = copy(row);
      if (!same(cur, act.after)) return { status: "conflict", action: copy(act) };
      const target = act.before == null ? { ...cur, deleted_at: stamp() } : copy(act.before as Row);
      for (const [k, v] of Object.entries(target)) if (k !== "id") row[k] = v;
      const kind = act.tool === "undo" ? "redo" : "undo";
      act.undone_at = stamp();
      const mine = log(kind, table, String(act.row_id), cur, row, String(act.id));
      return { status: "done", kind, action: copy(act), redo_id: kind === "undo" ? mine.id : null };
    },
  };

  const views: Record<string, () => Row[]> = { open_application_reminders: openReminders, redo_queue: redoQueue };
  const from = (t: string) => {
    let out = views[t] ? views[t]() : [...(tables[t] ??= [])];
    let cols = "*";
    const orders: [string, number][] = [];
    const b: Row = {};
    const chain = (f: (xs: Row[]) => Row[]) => ((out = f(out)), b);
    const project = (r: Row) => {
      if (cols === "*") return copy(r);
      const o: Row = {};
      for (const c of cols.split(",").map((s) => s.trim())) {
        const m = c.match(/^(\w+):(\w+)->>(\w+)$/);
        if (m) {
          const v = (r[m[2]] as Row | null)?.[m[3]];
          o[m[1]] = v == null ? null : String(v);
        } else o[c] = r[c] === undefined ? null : copy(r[c]); // a column the seed row left out reads as null, as in Postgres
      }
      return o;
    };
    const done = (shape: (xs: Row[]) => unknown) => {
      reads.push({ table: t, cols });
      return Promise.resolve(shape(out.map(project)));
    };
    const cmp = (x: unknown, z: unknown) => (String(x) < String(z) ? -1 : String(x) > String(z) ? 1 : 0);
    Object.assign(b, {
      select: (c?: string) => ((cols = c ?? "*"), b),
      eq: (c: string, v: unknown) => chain((xs) => xs.filter((r) => r[c] === v)),
      neq: (c: string, v: unknown) => chain((xs) => xs.filter((r) => r[c] !== v)),
      is: (c: string, v: unknown) => chain((xs) => xs.filter((r) => (v === null ? r[c] == null : r[c] === v))),
      in: (c: string, vs: unknown[]) => chain((xs) => xs.filter((r) => vs.includes(r[c]))),
      ilike: (c: string, p: string) => chain((xs) => xs.filter((r) => ilike(r[c], p))),
      gte: (c: string, v: string) => chain((xs) => xs.filter((r) => r[c] != null && String(r[c]) >= v)),
      lte: (c: string, v: string) => chain((xs) => xs.filter((r) => r[c] != null && String(r[c]) <= v)),
      gt: (c: string, v: string) => chain((xs) => xs.filter((r) => r[c] != null && String(r[c]) > v)),
      // Each order() adds a key after the ones before it, as PostgREST reads them.
      order: (c: string, o?: { ascending?: boolean }) => {
        orders.push([c, o?.ascending === false ? -1 : 1]);
        return chain((xs) => [...xs].sort((x, z) => {
          for (const [k, dir] of orders) {
            const d = typeof x[k] === "number" && typeof z[k] === "number" ? (x[k] as number) - (z[k] as number) : cmp(x[k], z[k]);
            if (d) return d * dir;
          }
          return 0;
        }));
      },
      limit: (k: number) => chain((xs) => xs.slice(0, k)),
      range: (a: number, z: number) => chain((xs) => xs.slice(a, z + 1)),
      single: () => done((xs) => (xs[0] ? { data: xs[0], error: null } : { data: null, error: { message: "no rows" } })),
      maybeSingle: () => done((xs) => ({ data: xs[0] ?? null, error: null })),
      then: (r: (v: unknown) => void, j?: (e: unknown) => void) => done((xs) => ({ data: xs, error: null })).then(r, j),
      update: (patch: Row) => ({ in: (c: string, vs: unknown[]) => {
        tables[t].filter((r) => vs.includes(r[c])).forEach((r) => Object.assign(r, patch));
        return Promise.resolve({ error: null });
      } }),
      delete: () => {
        throw new Error(`hard delete on ${t}`);
      },
    });
    return b;
  };
  const db = {
    from,
    rpc: async (fn: string, args: Row = {}) => {
      rpcs.push({ fn, args });
      const f = fns[fn];
      if (!f) return { data: null, error: { message: `no rpc ${fn}` } };
      return { data: f(args), error: null };
    },
  } as unknown as ConnectorDb;
  const writes = () => rpcs.filter((r) => !["lc_lookup", "leetcode_counts", "list_resume_files", "undo_action", "is_owner"].includes(r.fn));
  return { db, tables, rpcs, reads, live, writes };
}

type M = ReturnType<typeof model>;
const run = (m: M, name: string, input: Row) => tool(name).run(m.db, input, { now: NOW });
/** The owner says yes to whatever the call asks to confirm (tests/helpers/confirm.ts). */
const runYes = (m: M, name: string, input: Row) => confirming((i) => run(m, name, i), input);
const receipt = (o: ToolOutcome): Receipt => {
  if (o.status !== "saved") throw new Error(`expected saved, got ${JSON.stringify(o)}`);
  return o.receipt;
};
const sheet = (o: ToolOutcome): Row => {
  if (o.status !== "ok") throw new Error(`expected ok, got ${JSON.stringify(o)}`);
  return o.data;
};
const undo = (m: M, which: string) => undoLastTool.run(m.db, { which, source_text: "undo that" }, { now: NOW });

// ---- Seed data -----------------------------------------------------------------------------

const STRIPE_APP = uuid(1);
const JD = "Build payment APIs.\n  Requirements: Go, distributed systems.\n";
const stripeApp: Row = {
  id: STRIPE_APP, company: "Stripe", position: "SWE, New Grad", status: "Interview", applied_date: "2026-11-02", resume_name: "resume_stripe.pdf",
  job_description: JD, created_at: "2026-11-02T15:00:00Z", deleted_at: null,
};
const stripeResume: Row = {
  id: uuid(2), application_id: STRIPE_APP, reminder_id: null, pdf_name: "ritvik_mahapatra_resume_11_02_2026_stripe.pdf",
  created_at: "2026-11-02T16:00:00Z", deleted_at: null, tex: null,
};
const stripeCallback: Row = {
  id: uuid(3), company: "Stripe", application_id: STRIPE_APP, logical_date: "2026-11-20", kind: "OA", score: "508/600", outcome: "moved on",
  debrief: "Q3 took too long, rushed q4", created_at: "2026-11-20T20:00:00Z", deleted_at: null,
};
const stripeNext: Row = {
  id: uuid(4), company: "Stripe", application_id: STRIPE_APP, logical_date: "2026-12-01", kind: "Interview", score: null, outcome: null,
  debrief: null, created_at: "2026-11-25T20:00:00Z", deleted_at: null,
};
const stripeThread: Row = {
  id: uuid(5), callback_id: uuid(3), parent_id: null, body: "Recruiter said onsite is 4 rounds", created_at: "2026-11-22T18:00:00Z", edited_at: null, deleted_at: null,
};
const calendar: Row = {
  id: "cal", kind: "calendar", enabled: true,
  data: {
    timezone: TZ, from: TODAY, days: 7, link: "https://calendar.google.com",
    events: [
      { id: "c:1", calendarId: "c", eventId: "1", title: "Stripe onsite", allDay: false, start: "2026-12-01T15:00:00Z", end: "2026-12-01T19:00:00Z", calendar: "Work", color: null, location: "Zoom", link: "https://cal/1" },
      { id: "c:2", calendarId: "c", eventId: "2", title: "Stripes painting class", allDay: false, start: "2026-12-02T15:00:00Z", end: "2026-12-02T16:00:00Z", calendar: "Home", color: null, location: null, link: "https://cal/2" },
      { id: "c:3", calendarId: "c", eventId: "3", title: "Stripe recruiter chat", allDay: false, start: "2026-11-10T15:00:00Z", end: "2026-11-10T16:00:00Z", calendar: "Work", color: null, location: null, link: "https://cal/3" },
    ],
  },
};
const CATALOG: Row[] = [
  { id: "lc-1", title: "Two Sum", aliases: ["2sum"], difficulty: "easy", topic: "Arrays & Hashing" },
  { id: "lc-2", title: "Koko Eating Bananas", aliases: [], difficulty: "medium", topic: "Binary Search" },
  { id: "lc-3", title: "House Robber", aliases: ["robber"], difficulty: "medium", topic: "1-D DP" },
  { id: "lc-4", title: "House Robber II", aliases: ["robber"], difficulty: "medium", topic: "1-D DP" },
  { id: "lc-5", title: "Encode and Decode Strings", aliases: [], difficulty: "medium", topic: "Arrays & Hashing" },
  { id: "lc-6", title: "Valid Parentheses", aliases: [], difficulty: "easy", topic: "Stack" },
];
const attempt = (n: number, title: string, date: string, extra: Row = {}): Row => {
  const c = CATALOG.find((x) => x.title === title);
  return {
    id: uuid(n), logical_date: date, title, catalog_id: c?.id ?? null, difficulty: c?.difficulty ?? null, topic: c?.topic ?? null,
    inferred: false, minutes: 20, hints: "none", result: "solved", redo: false, notes: null, created_at: `${date}T20:00:00Z`, deleted_at: null, ...extra,
  };
};

const fullSeed = () => ({
  applications: [stripeApp],
  application_resumes: [stripeResume],
  callbacks: [stripeCallback, stripeNext],
  callback_updates: [stripeThread],
  watch_sources: [calendar],
  lc_catalog: CATALOG,
});

// ---- interview_day_sheet (spec 5.10 tests 1-5, 7) -------------------------------------------

describe("interview_day_sheet", () => {
  it("#1 a matching company returns the application, the job description verbatim and the resume files", async () => {
    const m = model(fullSeed());
    const d = sheet(await run(m, "interview_day_sheet", { company: "stripe" }));
    expect(d.company).toBe("Stripe");
    expect(d.application).toEqual({
      application_id: STRIPE_APP, talos_page: `/tabs/applications/${STRIPE_APP}`, position: "SWE, New Grad", status: "Interview", applied_date: "2026-11-02",
    });
    // Byte for byte, whitespace and all.
    expect(d.job_description).toBe(JD);
    expect(d.resume_files).toEqual([{ type: "PDF", file_name: "ritvik_mahapatra_resume_11_02_2026_stripe.pdf", saved_on: "2026-11-02" }]);
    // Callbacks with their saved scores, outcomes, debriefs and thread notes, oldest first.
    expect(d.callbacks).toMatchObject([
      { callback_id: uuid(3), date: "2026-11-20", kind: "OA", score: "508/600", outcome: "moved on", debrief: "Q3 took too long, rushed q4",
        notes: [{ body: "Recruiter said onsite is 4 rounds", added_on: "2026-11-22", reply: false }] },
      { callback_id: uuid(4), date: "2026-12-01", kind: "Interview", score: "none saved", outcome: "none saved", debrief: "none saved", notes: "none saved" },
    ]);
    // Only upcoming events whose title names the company as a word ("Stripes" isn't "Stripe").
    expect(d.calendar).toEqual([{ title: "Stripe onsite", day: "2026-12-01", time: "10:00 AM", calendar: "Work", location: "Zoom", link: "https://cal/1" }]);
    expect(d.apply_reminders).toBe("none saved");
    expect(m.writes()).toEqual([]);
  });

  it("#2 with no company, the next callback dated today or later is used", async () => {
    const later: Row = { ...stripeNext, id: uuid(6), company: "Ramp", logical_date: "2026-12-04", application_id: null };
    const m = model({ ...fullSeed(), callbacks: [stripeCallback, later, stripeNext] });
    const d = sheet(await run(m, "interview_day_sheet", {}));
    expect(d.company).toBe("Stripe");
    expect(d.next_interview).toEqual({ callback_id: uuid(4), date: "2026-12-01", kind: "Interview" });
    expect((d.application as Row).application_id).toBe(STRIPE_APP);
  });

  it("#2 a callback earlier today still counts as upcoming; nothing upcoming asks which company", async () => {
    const today: Row = { ...stripeNext, logical_date: TODAY };
    expect(sheet(await run(model({ ...fullSeed(), callbacks: [today] }), "interview_day_sheet", {})).company).toBe("Stripe");
    const o = await run(model({ ...fullSeed(), callbacks: [stripeCallback] }), "interview_day_sheet", {});
    expect(o).toMatchObject({ status: "needs_input" });
  });

  it("#3 a company with two applications returns needs_input with ids, and the picked id gives that one's sheet", async () => {
    const other: Row = { ...stripeApp, id: uuid(7), position: "SWE, Infrastructure", status: "Applied", applied_date: "2026-11-10", job_description: null };
    const m = model({ ...fullSeed(), applications: [stripeApp, other] });
    const o = await run(m, "interview_day_sheet", { company: "Stripe" });
    expect(o.status).toBe("needs_input");
    if (o.status !== "needs_input") return;
    expect(o.options).toHaveLength(2);
    expect(o.options!.join(" ")).toContain(`[application_id ${uuid(7)}]`);
    expect(o.options!.join(" ")).toContain(`[application_id ${STRIPE_APP}]`);
    const d = sheet(await run(m, "interview_day_sheet", { application_id: uuid(7) }));
    expect(d.application).toMatchObject({ application_id: uuid(7), position: "SWE, Infrastructure" });
    expect(d.job_description).toBe("none saved");
  });

  it("#3 two companies on the next callback day return needs_input naming both", async () => {
    const ramp: Row = { ...stripeNext, id: uuid(8), company: "Ramp", application_id: null };
    const m = model({ ...fullSeed(), callbacks: [stripeNext, ramp] });
    const o = await run(m, "interview_day_sheet", {});
    expect(o).toMatchObject({ status: "needs_input", options: ["Stripe", "Ramp"] });
    expect(sheet(await run(m, "interview_day_sheet", { company: "Ramp" })).company).toBe("Ramp");
  });

  it("#4 a missing job description, resume, callbacks, reminders, practice and calendar each say \"none saved\"", async () => {
    const bare: Row = { ...stripeApp, id: uuid(9), company: "Figma", job_description: null, resume_name: null };
    const m = model({ applications: [bare] });
    const d = sheet(await run(m, "interview_day_sheet", { company: "Figma" }));
    expect(d).toMatchObject({
      job_description: "none saved", resume_files: "none saved", callbacks: "none saved", apply_reminders: "none saved", calendar: "none saved",
      practice_last_7_days: { leetcode_attempts: "none saved", leetcode_problems: "none saved", mocks: { behavioral: "none saved", system_design: "none saved", ai_assisted: "none saved" } },
    });
    // An emptied job description ('' after clearing it) is missing too, never blank.
    const cleared = model({ applications: [{ ...bare, job_description: "" }] });
    expect(sheet(await run(cleared, "interview_day_sheet", { company: "Figma" })).job_description).toBe("none saved");
    expect(JSON.stringify(d)).not.toMatch(/:0[,}]/);
  });

  it("a company with only a to-apply entry gets a sheet; a company TALOS has nothing on is refused", async () => {
    const m = model({ application_reminders: [{ id: uuid(10), company: "Ramp", position: "SWE", noted_date: "2026-11-28", application_id: null, created_at: "x", deleted_at: null }] });
    const d = sheet(await run(m, "interview_day_sheet", { company: "ramp" }));
    expect(d).toMatchObject({ company: "Ramp", application: "none saved", apply_reminders: [{ position: "SWE", noted_date: "2026-11-28" }] });
    expect(await run(m, "interview_day_sheet", { company: "Nope Inc" })).toMatchObject({ status: "refused", code: "not_found" });
  });

  it("#5 practice counts match the LeetCode and mock rows of the last 7 logical days", async () => {
    const m = model({
      ...fullSeed(),
      leetcode_log: [
        attempt(20, "Two Sum", "2026-11-24"), // first day of the window
        attempt(21, "Two Sum", "2026-11-30"),
        attempt(22, "Valid Parentheses", "2026-11-28"),
        attempt(23, "House Robber", "2026-11-23"), // the day before: out
        attempt(24, "House Robber II", "2026-11-29", { deleted_at: "2026-11-29T21:00:00Z" }), // removed: out
      ],
      mock_sessions: [
        // 3:30am Nov 24 in New York is still logical Nov 23: out. 4:30am is Nov 24: in.
        { id: "ms1", created_at: "2026-11-24T08:30:00Z", role: "SWE", company: "", deleted_at: null },
        { id: "ms2", created_at: "2026-11-24T09:30:00Z", role: "SWE", company: "", deleted_at: null },
        { id: "ms3", created_at: "2026-11-30T14:00:00Z", role: "SWE", company: "Stripe", deleted_at: null },
        { id: "ms4", created_at: "2026-11-29T14:00:00Z", role: "SWE", company: "", deleted_at: "2026-11-29T15:00:00Z" },
      ],
      notes: [
        { id: "n1", kind: "sysdesign", logical_date: "2026-11-26", body: "Designed a rate limiter", deleted_at: null },
        { id: "n2", kind: "sysdesign", logical_date: "2026-11-20", body: "old", deleted_at: null },
        { id: "n3", kind: "aiassisted", logical_date: "2026-11-29", body: "Pair coded a cache", deleted_at: null },
        { id: "n4", kind: "journal", logical_date: "2026-11-29", body: "PRIVATE JOURNAL TEXT", deleted_at: null },
      ],
    });
    const d = sheet(await run(m, "interview_day_sheet", { company: "Stripe" }));
    expect(d.practice_last_7_days).toEqual({
      from: "2026-11-24", to: TODAY, leetcode_attempts: 3, leetcode_problems: 2,
      mocks: { behavioral: 2, system_design: 1, ai_assisted: 1 },
    });
    // Counts only: no note text, no journal, no problem names.
    const out = JSON.stringify(d);
    for (const s of ["PRIVATE JOURNAL TEXT", "rate limiter", "Pair coded", "Valid Parentheses"]) expect(out).not.toContain(s);
    expect(m.reads.filter((r) => r.table === "notes").every((r) => !r.cols.includes("body"))).toBe(true);
  });

  it("a non-owner's sheet neither reads nor mentions behavioral mocks, which are the owner's alone", async () => {
    const seed = { ...fullSeed(), mock_sessions: [{ id: "ms3", created_at: "2026-11-30T14:00:00Z", role: "SWE", company: "Stripe", deleted_at: null }] };
    const other = model(seed, { owner: false });
    const d = sheet(await run(other, "interview_day_sheet", { company: "Stripe" }));
    expect((d.practice_last_7_days as Row).mocks).toEqual({ system_design: "none saved", ai_assisted: "none saved" });
    expect(other.reads.some((r) => r.table === "mock_sessions")).toBe(false);
    const owner = model(seed);
    expect((sheet(await run(owner, "interview_day_sheet", { company: "Stripe" })).practice_last_7_days as Row).mocks).toMatchObject({ behavioral: 1 });
  });

  it("#7 no score, prediction or advice text, and nothing from journals, letters, Finances or graded mocks", async () => {
    const m = model({
      ...fullSeed(),
      mock_answers: [{ id: "a1", final_score: 9, feedback: { tip: "Speak slower" } }],
      notes: [{ id: "n4", kind: "journal", logical_date: "2026-11-29", body: "PRIVATE JOURNAL TEXT", deleted_at: null }],
      future_letters: [{ id: "fl", body: "Dear future me" }],
      finance_transactions: [{ id: "tx", description: "ACME PAYROLL", amount: 2500 }],
    });
    const d = sheet(await run(m, "interview_day_sheet", { company: "Stripe" }));
    // Every text value other than the owner's own saved words is what the server wrote. (Field
    // names such as "score" label the owner's saved score; the server writes no score of its own.)
    const own = new Set(["508/600", "moved on", "Q3 took too long, rushed q4", "Recruiter said onsite is 4 rounds", JD, "Stripe onsite"]);
    const values: string[] = [];
    JSON.stringify(d, (_, v) => (typeof v === "string" && !own.has(v) && values.push(v), v));
    const serverText = values.join("\n");
    expect(serverText).toContain("none saved");
    expect(serverText).not.toMatch(/\b(predict\w*|odds|chance\w*|likely|probab\w*|should|recommend\w*|advice|tip|grade\w*|scor(e|ed|ing)|verdict|great|strong|weak|ready)\b/i);
    expect(JSON.stringify(d)).not.toMatch(/PRIVATE JOURNAL|Dear future|ACME|Speak slower/);
    const touched = new Set(m.reads.map((r) => r.table));
    for (const t of ["mock_answers", "future_letters", "finance_transactions", "checking_balances", "vanguard_holdings", "plaid_items"]) expect(touched.has(t)).toBe(false);
  });
});

// ---- add_callback_note (spec 5.10 test 6) -------------------------------------------------

describe("add_callback_note", () => {
  it("#6 saves the owner's exact words on the callback's thread, and Undo removes it", async () => {
    const m = model(fullSeed());
    const words = "Prep: ask about the  ledger team's on-call.\nRe-read idempotency keys!";
    const r = receipt(await run(m, "add_callback_note", { callback_id: uuid(4), source_text: words }));
    expect(m.live("callback_updates").at(-1)).toMatchObject({ callback_id: uuid(4), parent_id: null, body: words });
    expect(r).toMatchObject({ table: "callback_updates", callback_id: uuid(4), body: words, logical_date: "2026-12-01" });
    expect(m.tables.actions.at(-1)).toMatchObject({ id: r.action_id, tool: "mcp:add_callback_note", table_name: "callback_updates" });
    // The debrief itself is untouched.
    expect(m.tables.callbacks.find((c) => c.id === uuid(4))!.debrief).toBeNull();

    const u = receipt(await undo(m, String(r.action_id)));
    expect(u.undid_action_id).toBe(r.action_id);
    expect(m.live("callback_updates").map((x) => x.body)).toEqual(["Recruiter said onsite is 4 rounds"]);
    // Soft delete: the row is still there.
    expect(m.tables.callback_updates.find((x) => x.id === r.row_id)!.deleted_at).toEqual(expect.any(String));
  });

  it("a note span is saved in the owner's spelling; words they didn't write are refused", async () => {
    const m = model(fullSeed());
    const text = "for stripe: Ask About On-Call. thanks";
    const r = receipt(await run(m, "add_callback_note", { callback_id: uuid(4), note: "ask about on-call.", source_text: text }));
    expect(r.body).toBe("Ask About On-Call.");
    const o = await run(m, "add_callback_note", { callback_id: uuid(4), note: "ask about the on-call rotation", source_text: text });
    expect(o).toMatchObject({ status: "refused", code: "not_in_source_text" });
  });

  it("by company: two callbacks ask which one by id; kind narrows to one; an unknown company is refused", async () => {
    const m = model(fullSeed());
    const o = await run(m, "add_callback_note", { company: "Stripe", source_text: "felt good" });
    expect(o).toMatchObject({ status: "needs_input" });
    if (o.status !== "needs_input") return;
    expect(o.options).toHaveLength(2);
    expect(o.options!.join(" ")).toContain(`[callback_id ${uuid(3)}]`);
    expect(m.writes()).toEqual([]);
    expect(receipt(await run(m, "add_callback_note", { company: "stripe", kind: "OA", source_text: "felt good" })).callback_id).toBe(uuid(3));
    expect(await run(m, "add_callback_note", { company: "Ramp", source_text: "x" })).toMatchObject({ status: "refused", code: "not_found" });
  });
});

// ---- Applications --------------------------------------------------------------------------

describe("add_application", () => {
  it("saves with chat's defaults (Applied, today) as mcp:add_application, and Undo removes it", async () => {
    const m = model();
    const r = receipt(await run(m, "add_application", { company: "Ramp", position: "night nurse", source_text: "just applied to Ramp for the night nurse role" }));
    expect(m.live("applications")).toMatchObject([{ company: "Ramp", position: "night nurse", status: "Applied", applied_date: TODAY, resume_name: null }]);
    expect(r).toMatchObject({ table: "applications", logical_date: TODAY, applied_date: TODAY, checked_off_reminder: null });
    expect(m.tables.actions[0]).toMatchObject({ id: r.action_id, tool: "mcp:add_application" });
    receipt(await undo(m, String(r.action_id)));
    expect(m.live("applications")).toEqual([]);
  });

  it("no role named: asks which one and writes nothing; the role in the owner's answer then saves, with the same receipt keys", async () => {
    const m = model();
    for (const position of [undefined, "", "   "]) {
      expect(await run(m, "add_application", { company: "Ramp", position, source_text: "just applied to Ramp" }))
        .toEqual({ status: "needs_input", question: "Which role did you apply for at Ramp?" });
    }
    expect(m.writes()).toEqual([]);
    const o = await run(m, "add_application", { company: "Ramp", position: "Pharmacist", source_text: "just applied to Ramp\nPharmacist" });
    expect(o.status === "saved" && Object.keys(o.receipt).sort()).toEqual([
      "action_id", "applied_date", "checked_off_reminder", "closed_reminders", "company", "logical_date", "position", "possible_duplicate_of", "row_id", "status", "summary", "table",
    ]);
    expect(m.live("applications")).toMatchObject([{ company: "Ramp", position: "Pharmacist", status: "Applied" }]);
  });

  it("the schema keeps its arguments and leaves position optional for old clients, and assumes no profession", () => {
    const t = CONNECTOR_TOOLS.find((x) => x.name === "add_application")!;
    const schema = t.inputSchema as { required: string[]; properties: Record<string, unknown> };
    expect(schema.required).toEqual(["company", "source_text"]);
    expect(Object.keys(schema.properties)).toEqual(["company", "position", "applied_date", "status", "confirmed", "confirm_token", "source_text"]);
    expect(JSON.stringify([t.description, schema])).not.toMatch(/\bSWE\b|defaults? to SWE/);
  });

  it("a company, role or status not in the owner's words is refused, and nothing is written", async () => {
    const m = model();
    const text = "applied to Ramp for backend";
    for (const input of [
      { company: "Stripe", position: "backend" }, { company: "Ramp", position: "Frontend" }, { company: "Ramp", position: "backend", status: "Ghosted" },
    ]) expect(await run(m, "add_application", { ...input, source_text: text })).toMatchObject({ status: "refused", code: "not_in_source_text" });
    expect(m.writes()).toEqual([]);
    // A known status in the owner's word is mapped the way chat maps it.
    receipt(await run(m, "add_application", { company: "Ramp", position: "backend", status: "oa", source_text: "applied to Ramp for backend, already at the OA" }));
    expect(m.live("applications")[0]).toMatchObject({ position: "backend", status: "OA Stage" });
  });

  it("finding 2: a standard status the owner didn't say is refused too (Offer for 'rejected me')", async () => {
    const m = model({ applications: [stripeApp] });
    expect(await run(m, "update_application_status", { company: "Stripe", status: "Offer", source_text: "Stripe rejected me" })).toMatchObject({ status: "refused", code: "not_in_source_text" });
    expect(await run(m, "add_application", { company: "Ramp", position: "SWE", status: "Rejected", source_text: "applied to Ramp for SWE" })).toMatchObject({ status: "refused", code: "not_in_source_text" });
    expect(m.writes()).toEqual([]);
  });

  it("checks off the matching to-apply entry, as chat does", async () => {
    const m = model({ application_reminders: [{ id: uuid(11), company: "Figma", position: "SWE", noted_date: "2026-11-20", application_id: null, created_at: "x", deleted_at: null }] });
    const r = receipt(await run(m, "add_application", { company: "figma", position: "SWE", source_text: "applied to figma for SWE" }));
    expect(m.rpcs.map((x) => x.fn)).toEqual(["apply_application_reminder"]);
    expect(r.checked_off_reminder).toBe(uuid(11));
    expect(r.summary).toContain("Checked off");
    expect(m.live("application_reminders")[0].application_id).toBe(r.row_id);
  });

  it("the same role on the same day asks first; confirmed saves a second one", async () => {
    const m = model({ applications: [{ ...stripeApp, position: "SWE", applied_date: TODAY }] });
    const o = await run(m, "add_application", { company: "Stripe", position: "SWE", source_text: "applied to Stripe for SWE" });
    expect(o).toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
    receipt(await run(m, "add_application", { company: "Stripe", position: "SWE", ...yes(o), source_text: "applied to Stripe for SWE" }));
    expect(m.live("applications")).toHaveLength(2);
  });

  it("9G-04: the same employer and role on any earlier day is a possible duplicate the owner decides on; it names the match and is never merged", async () => {
    const m = model({ applications: [{ ...stripeApp, company: "stripe ", position: "Software  Engineer", applied_date: "2026-06-01", status: "Rejected" }] });
    const text = "applied to Stripe for Software Engineer";
    const o = await run(m, "add_application", { company: "Stripe", position: "Software Engineer", source_text: text });
    expect(o).toMatchObject({ status: "needs_input" });
    expect((o as { question: string }).question).toContain("stripe  Software  Engineer is already in Applications (Rejected, applied Jun 1)");
    expect(m.writes()).toEqual([]);
    const r = receipt(await run(m, "add_application", { company: "Stripe", position: "Software Engineer", ...yes(o), source_text: text }));
    expect(r.possible_duplicate_of).toEqual([STRIPE_APP]);
    expect(m.live("applications")).toHaveLength(2);
    // A different role at the same employer is no question.
    receipt(await run(model({ applications: [stripeApp] }), "add_application", { company: "Stripe", position: "Recruiter", source_text: "applied to Stripe for Recruiter" }));
  });

  it("9G-04: an employer or role over the contract's 300 characters is refused, nothing saved", async () => {
    const m = model();
    const long = "A".repeat(301);
    expect(await run(m, "add_application", { company: long, position: "SWE", source_text: `applied to ${long} for SWE` })).toMatchObject({ status: "refused", code: "bad_input" });
    expect(m.writes()).toEqual([]);
  });

  it("applied_date: a past day within a year is echoed in the receipt; a future or bad one is refused", async () => {
    const m = model();
    // Nov 30 2026 is a Monday: Friday is Nov 27, echoed with its weekday so a wrong day shows.
    const r = receipt(await run(m, "add_application", { company: "Ramp", position: "SWE", applied_date: "2026-11-27", source_text: "applied to Ramp for SWE on friday" }));
    expect(r.summary).toContain("Fri Nov 27");
    for (const d of ["2026-12-01", "2025-11-01", "2026-02-30", "friday"]) {
      expect(await run(m, "add_application", { company: "Ramp", position: "SWE", applied_date: d, source_text: "applied to Ramp for SWE" })).toMatchObject({ status: "refused" });
    }
  });
});

describe("update_application_status", () => {
  it("maps the owner's word, saves an edit as mcp:update_application_status, and Undo restores the old status", async () => {
    const m = model({ applications: [stripeApp] });
    const r = receipt(await run(m, "update_application_status", { company: "STRIPE", status: "rejected", source_text: "stripe rejected me" }));
    expect(r).toMatchObject({ from: "Interview", to: "Rejected", row_id: STRIPE_APP });
    expect(m.live("applications")[0]).toMatchObject({ status: "Rejected", position: "SWE, New Grad", resume_name: "resume_stripe.pdf", job_description: JD });
    expect(m.tables.actions[0]).toMatchObject({ tool: "mcp:update_application_status", table_name: "applications" });
    receipt(await undo(m, String(r.action_id)));
    expect(m.live("applications")[0].status).toBe("Interview");
  });

  it("two applications at the company ask which by id; the picked id is the one changed", async () => {
    const ml: Row = { ...stripeApp, id: uuid(12), position: "ML Engineer", status: "Applied" };
    const m = model({ applications: [stripeApp, ml] });
    const o = await run(m, "update_application_status", { company: "Stripe", status: "OA", source_text: "stripe moved me to OA" });
    expect(o.status).toBe("needs_input");
    if (o.status !== "needs_input") return;
    expect(o.options!.join(" ")).toContain(`[application_id ${uuid(12)}]`);
    expect(m.writes()).toEqual([]);
    receipt(await run(m, "update_application_status", { application_id: uuid(12), status: "OA", source_text: "stripe moved me to OA" }));
    expect(m.live("applications").find((a) => a.id === uuid(12))!.status).toBe("OA Stage");
    // A role that only prefixes one ("ML" ~ "ML Engineer") is offered, not written; the exact role is written.
    const close = await run(m, "update_application_status", { company: "Stripe", which: "ML", status: "rejected", source_text: "Stripe ML rejected" });
    expect(close).toMatchObject({ status: "needs_input", options: [expect.stringContaining(`[application_id ${uuid(12)}]`)] });
    receipt(await run(m, "update_application_status", { company: "Stripe", which: "ML Engineer", status: "rejected", source_text: "Stripe ML engineer rejected" }));
    expect(m.live("applications").find((a) => a.id === uuid(12))!.status).toBe("Rejected");
  });

  it("no application is refused; the same status again writes nothing", async () => {
    const m = model({ applications: [stripeApp] });
    expect(await run(m, "update_application_status", { company: "Ramp", status: "rejected", source_text: "ramp rejected" })).toMatchObject({ status: "refused", code: "not_found" });
    expect(await run(m, "update_application_status", { company: "Stripe", status: "interview", source_text: "stripe interview" })).toMatchObject({ status: "refused", code: "no_change" });
    expect(m.writes()).toEqual([]);
  });

  it("finding 1: a named role no application has asks, never changes another; status never picks between applications", async () => {
    const m = model({ applications: [{ ...stripeApp, position: "SWE", status: "Applied" }] });
    const o = await run(m, "update_application_status", { company: "Stripe", which: "Data Scientist", status: "rejected", source_text: "Stripe rejected my Data Scientist application" });
    expect(o).toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
    const two = model({ applications: [{ ...stripeApp, status: "Rejected" }, { ...stripeApp, id: uuid(13), position: "SWE, Infra", status: "Applied" }] });
    expect(await run(two, "update_application_status", { company: "Stripe", status: "rejected", source_text: "Stripe rejected me" })).toMatchObject({ status: "needs_input" });
    expect(two.writes()).toEqual([]);
  });

  it("finding 3: a no-op is never a saved receipt, so 'undo that' can't reach an older write through it", async () => {
    const m = model({ applications: [stripeApp], lc_catalog: CATALOG, leetcode_log: [attempt(50, "Two Sum", "2026-11-27", { redo: true })] });
    expect((await run(m, "update_application_status", { company: "Stripe", status: "Interview", source_text: "stripe interview" })).status).toBe("refused");
    expect(await run(m, "add_to_redo_queue", { title: "Two Sum", source_text: "redo two sum" })).toMatchObject({ status: "refused", code: "no_change" });
    expect(m.writes()).toEqual([]);
  });

  it("finding 4: % and _ in a company name are literal", async () => {
    const m = model({ applications: [{ ...stripeApp, company: "100 Percent Labs" }] });
    expect(await run(m, "update_application_status", { company: "100% Labs", status: "rejected", source_text: "100% Labs rejected me" })).toMatchObject({ status: "refused", code: "not_found" });
    expect(await run(m, "interview_day_sheet", { company: "100% Labs" })).toMatchObject({ status: "refused", code: "not_found" });
    expect(m.writes()).toEqual([]);
  });
});

// ---- Callbacks -----------------------------------------------------------------------------

describe("log_callback", () => {
  it("saves score, outcome and debrief verbatim as mcp:log_callback, and Undo removes it", async () => {
    const m = model({ applications: [stripeApp] });
    const text = "Stripe OA today, 508/600. Moved On! q3 was rough";
    const r = receipt(await run(m, "log_callback", { company: "Stripe", kind: "OA", score: "508/600", outcome: "moved on!", debrief: "q3 was rough", source_text: text }));
    expect(m.live("callbacks")[0]).toMatchObject({ company: "Stripe", kind: "OA", score: "508/600", outcome: "Moved On!", debrief: "q3 was rough", logical_date: TODAY, application_id: STRIPE_APP });
    expect(r).toMatchObject({ table: "callbacks", has_application: true });
    expect(m.tables.actions[0].tool).toBe("mcp:log_callback");
    receipt(await undo(m, String(r.action_id)));
    expect(m.live("callbacks")).toEqual([]);
  });

  it("a score that isn't the owner's exact one is refused (50/60 isn't in 508/600)", async () => {
    const m = model();
    expect(await run(m, "log_callback", { company: "TikTok", kind: "OA", score: "50/60", source_text: "TikTok OA 508/600" })).toMatchObject({ status: "refused", code: "not_in_source_text" });
    expect(await run(m, "log_callback", { company: "TikTok", kind: "OA", debrief: "it went great", source_text: "TikTok OA 508/600" })).toMatchObject({ status: "refused" });
    expect(m.writes()).toEqual([]);
  });

  it("no kind asks with the three kinds; no application says so in the receipt", async () => {
    const m = model();
    expect(await run(m, "log_callback", { company: "Ramp", source_text: "ramp call went fine" })).toMatchObject({ status: "needs_input", options: ["OA", "Interview", "Recruiter"] });
    const r = receipt(await run(m, "log_callback", { company: "Ramp", kind: "Recruiter", source_text: "ramp call went fine" }));
    expect(r.has_application).toBe(false);
    expect(r.summary).toContain("no Ramp application");
  });

  it("a scheduled interview can be dated ahead and is echoed; the same company, kind and day asks first", async () => {
    const m = model();
    const r = receipt(await run(m, "log_callback", { company: "Ramp", kind: "Interview", date: "2026-12-04", source_text: "Ramp interview friday" }));
    expect(r.summary).toContain("Dec 4");
    expect(await run(m, "log_callback", { company: "ramp", kind: "Interview", date: "2026-12-04", source_text: "Ramp interview friday" })).toMatchObject({ status: "needs_input" });
    expect(await run(m, "log_callback", { company: "Ramp", kind: "Interview", date: "2026-08-01", source_text: "Ramp interview" })).toMatchObject({ status: "refused", code: "out_of_range" });
  });
});

// ---- LeetCode ------------------------------------------------------------------------------

describe("log_leetcode", () => {
  it("logs a catalog problem with the minutes the owner typed, as mcp:log_leetcode, and Undo removes it", async () => {
    const m = model({ lc_catalog: CATALOG });
    const text = "koko eating bananas 25 minutes, solved, no hints. binary search on k";
    const r = receipt(await run(m, "log_leetcode", { title: "koko eating bananas", time_text: "25 minutes", result: "solved", hints: "none", notes: "binary search on k", source_text: text }));
    expect(m.live("leetcode_log")[0]).toMatchObject({ title: "Koko Eating Bananas", catalog_id: "lc-2", difficulty: "medium", minutes: 25, result: "solved", hints: "none", notes: "binary search on k", redo: false, logical_date: TODAY });
    expect(r).toMatchObject({ table: "leetcode_log", title: "Koko Eating Bananas", in_catalog: true, minutes: 25 });
    expect(m.rpcs.find((x) => x.fn === "log_leetcode")!.args).toMatchObject({ p_tool: "mcp:log_leetcode", p_inferred: true });
    receipt(await undo(m, String(r.action_id)));
    expect(m.live("leetcode_log")).toEqual([]);
  });

  it("a time the owner didn't type is refused (10 minutes isn't in 100 minutes); notes must be their words", async () => {
    const m = model({ lc_catalog: CATALOG });
    expect(await run(m, "log_leetcode", { title: "Two Sum", time_text: "10 minutes", source_text: "two sum 100 minutes" })).toMatchObject({ status: "refused", code: "not_in_source_text" });
    expect(await run(m, "log_leetcode", { title: "Two Sum", notes: "used a hashmap", source_text: "two sum 10 minutes" })).toMatchObject({ status: "refused", code: "not_in_source_text" });
    expect(m.writes()).toEqual([]);
  });

  it("an alias naming two problems asks which; the picked title logs that one", async () => {
    const m = model({ lc_catalog: CATALOG });
    const o = await run(m, "log_leetcode", { title: "robber", source_text: "did robber" });
    expect(o).toMatchObject({ status: "needs_input", options: ["House Robber", "House Robber II"] });
    expect(m.writes()).toEqual([]);
    receipt(await run(m, "log_leetcode", { title: "House Robber II", source_text: "did robber" }));
    expect(m.live("leetcode_log")[0].title).toBe("House Robber II");
  });

  it("a clear word match takes the catalog title; a close one asks, and as_typed keeps the owner's name", async () => {
    const m = model({ lc_catalog: CATALOG });
    receipt(await run(m, "log_leetcode", { title: "encode decode strings", source_text: "encode decode strings 30 min" }));
    expect(m.live("leetcode_log")[0].title).toBe("Encode and Decode Strings");
    const o = await run(m, "log_leetcode", { title: "valid parenthesis checker", source_text: "valid parenthesis checker" });
    expect(o.status).toBe("needs_input");
    if (o.status !== "needs_input") return;
    expect(o.options!.at(-1)).toBe("valid parenthesis checker (as typed)");
    receipt(await run(m, "log_leetcode", { title: "valid parenthesis checker", as_typed: true, difficulty: "easy", source_text: "valid parenthesis checker" }));
    expect(m.live("leetcode_log")[1]).toMatchObject({ title: "valid parenthesis checker", catalog_id: null, difficulty: "easy", inferred: true });
    // A name that's neither the owner's words nor a catalog title is refused.
    expect(await run(m, "log_leetcode", { title: "Merge Intervals", source_text: "did a problem" })).toMatchObject({ status: "refused", code: "not_in_source_text" });
  });

  it("over the minutes limit asks first; redo true puts it on the queue", async () => {
    const m = model({ lc_catalog: CATALOG });
    expect(await run(m, "log_leetcode", { title: "Two Sum", time_text: "500 minutes", source_text: "two sum 500 minutes" })).toMatchObject({ status: "needs_input" });
    const r = receipt(await runYes(m, "log_leetcode", { title: "Two Sum", redo: true, source_text: "two sum, redo it" }));
    expect(r.summary).toContain("redo queue");
    expect(receiptless(await run(m, "list_redo_queue", {}))).toMatchObject({ items: [{ redo_id: r.row_id, title: "Two Sum" }] });
  });
});

const receiptless = (o: ToolOutcome) => (o.status === "ok" ? o.data : o);

describe("the redo queue", () => {
  it("an empty queue says no entries", async () => {
    expect(receiptless(await run(model(), "list_redo_queue", {}))).toMatchObject({ items: "no entries" });
  });

  it("add_to_redo_queue marks the latest attempt, and Undo takes it back off", async () => {
    const m = model({ lc_catalog: CATALOG, leetcode_log: [attempt(30, "Two Sum", "2026-11-20"), attempt(31, "Two Sum", "2026-11-27")] });
    const r = receipt(await run(m, "add_to_redo_queue", { title: "2sum", source_text: "put 2sum back in redo" }));
    expect(r).toMatchObject({ row_id: uuid(31), redo: true });
    expect(m.tables.actions[0]).toMatchObject({ tool: "mcp:add_to_redo_queue", table_name: "leetcode_log" });
    expect((receiptless(await run(m, "list_redo_queue", {})) as Row).items).toMatchObject([{ redo_id: uuid(31) }]);
    receipt(await undo(m, String(r.action_id)));
    expect((receiptless(await run(m, "list_redo_queue", {})) as Row).items).toBe("no entries");
    expect(await run(m, "add_to_redo_queue", { title: "Valid Parentheses", source_text: "redo valid parentheses" })).toMatchObject({ status: "refused", code: "not_found" });
  });

  it("clear_redo_item clears by name, asks by id when two items match, and Undo puts it back", async () => {
    const m = model({
      lc_catalog: CATALOG,
      leetcode_log: [
        attempt(40, "House Robber", "2026-11-20", { redo: true }),
        attempt(41, "House Robber II", "2026-11-21", { redo: true }),
        attempt(42, "Two Sum", "2026-11-22", { redo: true }),
      ],
    });
    const o = await run(m, "clear_redo_item", { title: "robber", source_text: "clear robber from redo" });
    expect(o.status).toBe("needs_input");
    if (o.status !== "needs_input") return;
    expect(o.options!.join(" ")).toContain(`[redo_id ${uuid(41)}]`);
    expect(m.writes()).toEqual([]);
    const r = receipt(await run(m, "clear_redo_item", { redo_id: uuid(41), source_text: "the second one" }));
    expect(r).toMatchObject({ row_id: uuid(41), redo: false });
    receipt(await run(m, "clear_redo_item", { title: "two sum", source_text: "clear two sum" }));
    expect(((receiptless(await run(m, "list_redo_queue", {})) as Row).items as Row[]).map((i) => i.title)).toEqual(["House Robber"]);
    receipt(await undo(m, String(r.action_id)));
    expect(((receiptless(await run(m, "list_redo_queue", {})) as Row).items as Row[]).map((i) => i.title)).toEqual(["House Robber", "House Robber II"]);
    expect(await run(m, "clear_redo_item", { title: "Koko Eating Bananas", source_text: "clear koko" })).toMatchObject({ status: "refused", code: "not_found" });
  });
});

// ---- Cross-cutting -------------------------------------------------------------------------

describe("slice 3 across the connector", () => {
  it("every slice 3 tool is served, with a title and its annotations; reads are read-only", () => {
    for (const t of slice3Tools) {
      expect(CONNECTOR_TOOLS).toContain(t);
      expect(t.title.trim()).not.toBe("");
      expect(t.annotations.readOnlyHint).toBe(["list_redo_queue", "interview_day_sheet"].includes(t.name));
    }
  });

  it("every write's table is one undo_last can undo", () => {
    for (const t of ["applications", "callbacks", "callback_updates", "leetcode_log"]) expect(UNDO_TABLES).toContain(t);
  });

  it("'undo last' reaches a slice 3 write logged after a weight", async () => {
    const m = model();
    m.tables.weights = [];
    const r = receipt(await run(m, "log_callback", { company: "Ramp", kind: "OA", source_text: "ramp OA done" }));
    const u = receipt(await undoLastTool.run(m.db, { source_text: "undo that" }, { now: NOW }));
    expect(u.undid_action_id).toBe(r.action_id);
    expect(m.live("callbacks")).toEqual([]);
  });

  it("every write tool requires source_text", async () => {
    for (const t of slice3Tools.filter((x) => !x.annotations.readOnlyHint)) {
      expect(await t.run(model().db, { company: "Ramp", title: "Two Sum", status: "rejected" }, { now: NOW })).toMatchObject({ status: "refused", code: "invalid_input" });
    }
  });
});

// ---- Review round 1 ------------------------------------------------------------------------

describe("review round 1 fixes", () => {
  it("finding 5: with no company, the next Interview is used, not an earlier recruiter call", async () => {
    const call: Row = { ...stripeNext, id: uuid(60), company: "Ramp", kind: "Recruiter", logical_date: TODAY, application_id: null };
    const m = model({ ...fullSeed(), callbacks: [call, stripeNext] });
    expect(sheet(await run(m, "interview_day_sheet", {})).company).toBe("Stripe");
  });

  it("finding 6: a LaTeX snapshot is listed as a snapshot, never as a sent file", async () => {
    const snap: Row = { id: uuid(61), application_id: STRIPE_APP, reminder_id: null, pdf_name: null, tex: "\\documentclass{}", created_at: "2026-11-25T16:00:00Z", deleted_at: null };
    const m = model({ ...fullSeed(), application_resumes: [stripeResume, snap] });
    const d = sheet(await run(m, "interview_day_sheet", { company: "Stripe" }));
    expect(d.resume_files).toEqual([
      { type: "LaTeX snapshot", file_name: "none saved", saved_on: "2026-11-25" },
      { type: "PDF", file_name: "ritvik_mahapatra_resume_11_02_2026_stripe.pdf", saved_on: "2026-11-02" },
    ]);
    expect(d).not.toHaveProperty("resume_sent");
  });

  it("finding 7: a backdated attempt marked redo says it isn't on the queue when a later attempt is the latest", async () => {
    const m = model({ lc_catalog: CATALOG, leetcode_log: [attempt(62, "Two Sum", TODAY)] });
    const r = receipt(await runYes(m, "log_leetcode", { title: "Two Sum", redo: true, date: "2026-11-29", source_text: "two sum yesterday, redo it" }));
    expect(r.on_redo_queue).toBe(false);
    expect(r.summary).toContain("isn't on the redo queue");
    expect(r.summary).not.toContain("On the redo queue");
    const fresh = receipt(await runYes(model({ lc_catalog: CATALOG }), "log_leetcode", { title: "Two Sum", redo: true, source_text: "two sum, redo it" }));
    expect(fresh).toMatchObject({ on_redo_queue: true });
  });

  it("finding 9: part of a number isn't the owner's number (5 min in 2.5 min, 600 in 508/600)", async () => {
    const m = model({ lc_catalog: CATALOG });
    expect(await run(m, "log_leetcode", { title: "Two Sum", time_text: "5 min", source_text: "Two Sum, 2.5 min" })).toMatchObject({ status: "refused", code: "not_in_source_text" });
    expect(await run(m, "log_callback", { company: "TikTok", kind: "OA", score: "600", source_text: "TikTok OA 508/600" })).toMatchObject({ status: "refused", code: "not_in_source_text" });
    receipt(await run(m, "log_leetcode", { title: "Two Sum", time_text: "2.5 min", source_text: "Two Sum, 2.5 min" }));
    expect(m.live("leetcode_log")[0].minutes).toBe(2.5);
  });

  it("finding 12: a note is copied exactly even when case folding changes lengths before it", async () => {
    const m = model(fullSeed());
    const text = "İpek: “Ask About On-Call.” thanks";
    const r = receipt(await run(m, "add_callback_note", { callback_id: uuid(4), note: "“ask about on-call.”", source_text: text }));
    expect(r.body).toBe("“Ask About On-Call.”");
  });
});

// ---- Review round 2 ------------------------------------------------------------------------

describe("review round 2 fixes", () => {
  it("finding 1: a role that only prefixes another (SWE I ~ SWE II) is asked, never written", async () => {
    const m = model({ applications: [{ ...stripeApp, position: "SWE II", status: "Applied" }] });
    expect(await run(m, "update_application_status", { company: "Stripe", which: "SWE I", status: "rejected", source_text: "Stripe rejected my SWE I application" }))
      .toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
  });

  it("finding 2: a written-out date the passed date doesn't match is asked", async () => {
    const m = model();
    expect(await run(m, "add_application", { company: "Ramp", position: "SWE", applied_date: "2026-11-28", source_text: "I applied to Ramp for SWE on 2026-11-27" })).toMatchObject({ status: "needs_input" });
    expect(await run(m, "log_callback", { company: "Ramp", kind: "Interview", date: "2026-12-05", source_text: "Ramp onsite Dec 4" })).toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
    receipt(await run(m, "add_application", { company: "Ramp", position: "SWE", applied_date: "2026-11-27", source_text: "I applied to Ramp for SWE on 2026-11-27" }));
    receipt(await run(m, "log_callback", { company: "Ramp", kind: "Interview", date: "2026-12-04", source_text: "Ramp onsite December 4th" }));
  });

  it("finding 4: * in a company name is literal too (PostgREST reads * as %)", async () => {
    const m = model({ applications: [{ ...stripeApp, company: "Apex Capital" }], callbacks: [{ ...stripeNext, company: "Apex Capital" }] });
    expect(await run(m, "update_application_status", { company: "A* Capital", status: "rejected", source_text: "A* Capital rejected me" })).toMatchObject({ status: "refused", code: "not_found" });
    expect(await run(m, "add_callback_note", { company: "A* Capital", source_text: "note" })).toMatchObject({ status: "refused", code: "not_found" });
    expect(await run(m, "interview_day_sheet", { company: "A* Capital" })).toMatchObject({ status: "refused", code: "not_found" });
    expect(m.writes()).toEqual([]);
  });

  it("finding 9: part of a spaced score isn't the owner's score (600 in 508 / 600)", async () => {
    const m = model();
    expect(await run(m, "log_callback", { company: "TikTok", kind: "OA", score: "600", source_text: "TikTok OA 508 / 600" })).toMatchObject({ status: "refused", code: "not_in_source_text" });
    receipt(await run(m, "log_callback", { company: "TikTok", kind: "OA", score: "508 / 600", source_text: "TikTok OA 508 / 600" }));
  });

  it("finding 15: a failed redo-queue check after the write still returns the saved receipt", async () => {
    const m = model({ lc_catalog: CATALOG });
    const loose = m.db as unknown as { from: (t: string) => unknown };
    const from = loose.from.bind(loose);
    loose.from = (t: string) => {
      if (t !== "redo_queue") return from(t);
      const b: Record<string, unknown> = {};
      Object.assign(b, { select: () => b, eq: () => b, then: (r: (v: unknown) => void) => r({ data: null, error: { message: "timeout" } }) });
      return b;
    };
    const r = receipt(await runYes(m, "log_leetcode", { title: "Two Sum", redo: true, source_text: "two sum, redo it" }));
    expect(r).toMatchObject({ on_redo_queue: null, action_id: expect.any(String) });
    expect(m.live("leetcode_log")).toHaveLength(1);
  });

  it("finding 16: saving would close another role's only to-apply entry: asked first", async () => {
    const rem = { id: uuid(70), company: "Stripe", position: "ML", noted_date: "2026-11-20", application_id: null, created_at: "x", deleted_at: null };
    const m = model({ application_reminders: [rem] });
    const o = await run(m, "add_application", { company: "Stripe", position: "Infrastructure", source_text: "I applied to Stripe for Infrastructure" });
    expect(o).toMatchObject({ status: "needs_input" });
    if (o.status === "needs_input") expect(o.question).toContain("Stripe ML");
    expect(m.writes()).toEqual([]);
    receipt(await run(m, "add_application", { company: "Stripe", position: "Infrastructure", ...yes(o), source_text: "I applied to Stripe for Infrastructure" }));
    // Two open entries for other roles: the database closes neither, so nothing is asked.
    const two = model({ application_reminders: [rem, { ...rem, id: uuid(71), position: "Data" }] });
    receipt(await run(two, "add_application", { company: "Stripe", position: "Infrastructure", source_text: "I applied to Stripe for Infrastructure" }));
  });

  it("redo is always asked first, even when the owner's words mention redo", async () => {
    for (const src of ["two sum, redo it", "two sum, don't put it in redo"]) {
      const m = model({ lc_catalog: CATALOG });
      const o = await run(m, "log_leetcode", { title: "Two Sum", redo: true, source_text: src });
      expect(o).toMatchObject({ status: "needs_input" });
      expect(o.status === "needs_input" && o.question).toContain("This puts Two Sum on the redo queue.");
      expect(m.writes()).toEqual([]);
    }
    // Without redo, nothing about the queue is asked.
    receipt(await run(model({ lc_catalog: CATALOG }), "log_leetcode", { title: "Two Sum", source_text: "two sum, redo it later maybe" }));
  });

  it("finding 17: redo the owner's words don't mention is asked first", async () => {
    const m = model({ lc_catalog: CATALOG });
    expect(await run(m, "log_leetcode", { title: "Two Sum", redo: true, source_text: "two sum, failed" })).toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
    receipt(await runYes(m, "log_leetcode", { title: "Two Sum", redo: true, source_text: "two sum, failed" }));
  });
});

// ---- Review round 3 ------------------------------------------------------------------------

describe("review round 3 fixes", () => {
  it("finding 1: roles chat's words can't read only match their own text (営業職 isn't 研究職)", async () => {
    const m = model({ applications: [{ ...stripeApp, position: "研究職", status: "Applied" }] });
    expect(await run(m, "update_application_status", { company: "Stripe", which: "営業職", status: "rejected", source_text: "Stripe rejected my 営業職 application" }))
      .toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
    receipt(await run(m, "update_application_status", { company: "Stripe", which: "研究職", status: "rejected", source_text: "Stripe rejected my 研究職 application" }));
  });

  it("finding 2: a written date is checked when the date is left out, and its year counts", async () => {
    const m = model();
    expect(await run(m, "add_application", { company: "Ramp", position: "SWE", source_text: "I applied to Ramp for SWE on 2026-11-27" })).toMatchObject({ status: "needs_input" });
    expect(await run(m, "log_callback", { company: "Ramp", kind: "OA", date: "2027-11-15", source_text: "My Ramp OA was on 2026-11-15" })).toMatchObject({ status: "needs_input" });
    expect(await run(m, "log_callback", { company: "Ramp", kind: "OA", date: "2026-12-15", source_text: "Ramp OA on 2025-12-15" })).toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
    receipt(await run(m, "log_callback", { company: "Ramp", kind: "OA", date: "2026-11-15", source_text: "My Ramp OA was on 2026-11-15" }));
  });

  it("finding 16: every same-role entry the save closes is asked about and named in the receipt", async () => {
    const rem = { id: uuid(80), company: "Stripe", position: "SWE", noted_date: "2026-11-20", application_id: null, created_at: "x", deleted_at: null };
    const m = model({ application_reminders: [rem, { ...rem, id: uuid(81), noted_date: "2026-11-25" }] });
    const o = await run(m, "add_application", { company: "Stripe", position: "SWE", source_text: "applied to Stripe for SWE" });
    expect(o).toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
    const r = receipt(await run(m, "add_application", { company: "Stripe", position: "SWE", ...yes(o), source_text: "applied to Stripe for SWE" }));
    expect(r.closed_reminders).toEqual([uuid(80), uuid(81)]);
  });

  it("finding 18: one question lists every effect, so a yes to one never approves another unseen", async () => {
    const rem = { id: uuid(82), company: "Stripe", position: "ML", noted_date: "2026-11-20", application_id: null, created_at: "x", deleted_at: null };
    const m = model({ applications: [{ ...stripeApp, position: "Infrastructure", applied_date: TODAY }], application_reminders: [rem] });
    const o = await run(m, "add_application", { company: "Stripe", position: "Infrastructure", source_text: "applied to Stripe for Infrastructure" });
    expect(o.status).toBe("needs_input");
    if (o.status === "needs_input") {
      expect(o.question).toContain("already in Applications");
      expect(o.question).toContain("Stripe ML");
    }
    const lc = model({ lc_catalog: CATALOG });
    const q = await run(lc, "log_leetcode", { title: "Two Sum", time_text: "500 minutes", redo: true, source_text: "two sum 500 minutes" });
    expect(q.status).toBe("needs_input");
    if (q.status === "needs_input") {
      expect(q.question).toContain("500 minutes");
      expect(q.question).toContain("redo");
    }
  });

  it("finding 19: a numbered label's colon doesn't swallow the time after it", async () => {
    const m = model({ lc_catalog: CATALOG });
    const r = receipt(await run(m, "log_leetcode", { title: "Two Sum", time_text: "25 minutes", source_text: "Two Sum, attempt 2: 25 minutes, solved" }));
    expect(r.minutes).toBe(25);
  });
});

// ---- Review round 4 (fixed after the last review round) -----------------------------------

describe("review round 4 fixes", () => {
  it("finding 1: an automatic write needs the same full role text (SWE（大阪） isn't SWE（東京）)", async () => {
    const m = model({ applications: [{ ...stripeApp, position: "SWE（東京）", status: "Applied" }] });
    expect(await run(m, "update_application_status", { company: "Stripe", which: "SWE（大阪）", status: "rejected", source_text: "Stripe rejected my SWE（大阪） application" }))
      .toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
  });

  it("finding 2: a month-name date's written year counts", async () => {
    const m = model();
    expect(await run(m, "log_callback", { company: "Ramp", kind: "OA", date: "2027-11-15", source_text: "My Ramp OA was on November 15, 2026" })).toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
    receipt(await run(m, "log_callback", { company: "Ramp", kind: "OA", date: "2026-11-15", source_text: "My Ramp OA was on November 15, 2026" }));
  });

  it("finding 20: the question promises no job description move", async () => {
    const rem = { id: uuid(90), company: "Stripe", position: "SWE", noted_date: "2026-11-20", application_id: null, created_at: "x", deleted_at: null };
    const m = model({ application_reminders: [rem, { ...rem, id: uuid(91) }] });
    const o = await run(m, "add_application", { company: "Stripe", position: "SWE", source_text: "applied to Stripe for SWE" });
    expect(o.status).toBe("needs_input");
    if (o.status === "needs_input") expect(o.question).not.toContain("job description");
  });

  it("finding 21: a word that starts like a month isn't a date (decided 25 minutes)", async () => {
    const m = model();
    receipt(await run(m, "log_callback", { company: "Ramp", kind: "OA", source_text: "Ramp OA today. I decided 25 minutes was enough and got 100%" }));
  });
});

// ---- Chat is unchanged ---------------------------------------------------------------------
// Chat's commits now call the shared functions; the database calls they make are the same as before.

describe("chat's job-search commits make the same database calls", () => {
  it("add_application, apply_application_update, log_callback and log_leetcode", async () => {
    const f = fakeDb({ rpc: { log_callback: (a) => ({ status: "saved", row: { id: "c1", company: a.p_company, kind: a.p_kind, score: a.p_score, logical_date: a.p_date }, action_id: "a1", has_application: false }) } });
    await TOOLS.add_application.commit({ company: "Ramp", position: "SWE", applied_date: "2026-10-11", status: "Applied", reminder_id: null }, f.db);
    await TOOLS.add_application.commit({ company: "Figma", position: "SWE", applied_date: "2026-10-11", status: "Applied", reminder_id: "rem1" }, f.db);
    await TOOLS.apply_application_update.commit({ id: "app1", company: "Ramp", position: "SWE", applied_date: "2026-10-01", status: "Rejected", resume_name: "cv.pdf" }, f.db);
    const cb = await TOOLS.log_callback.commit({ date: "2026-10-11", company: "Ramp", kind: "OA", score: "5/6", outcome: null, debrief: "ok" }, f.db);
    await TOOLS.log_leetcode.commit({ date: "2026-10-11", title: "Two Sum", minutes: 10, hints: "none", result: "solved", redo: false, notes: null, difficulty: null, topic: null }, f.db);
    expect(f.rpcs).toEqual([
      { fn: "save_application", args: { p_company: "Ramp", p_position: "SWE", p_applied_date: "2026-10-11", p_status: "Applied", p_tool: "add_application" } },
      { fn: "apply_application_reminder", args: { p_id: "rem1", p_date: "2026-10-11", p_tool: "add_application" } },
      { fn: "update_application", args: { p_id: "app1", p_company: "Ramp", p_position: "SWE", p_applied_date: "2026-10-01", p_status: "Rejected", p_resume_name: "cv.pdf", p_tool: "update_application" } },
      { fn: "log_callback", args: { p_date: "2026-10-11", p_company: "Ramp", p_kind: "OA", p_score: "5/6", p_outcome: null, p_debrief: "ok", p_tool: "log_callback" } },
      { fn: "log_leetcode", args: { p_date: "2026-10-11", p_title: "Two Sum", p_minutes: 10, p_hints: "none", p_result: "solved", p_redo: false, p_notes: null, p_difficulty: null, p_topic: null, p_inferred: true, p_tool: "log_leetcode" } },
    ]);
    // The no-application offer still comes with a chat callback.
    expect(cb).toMatchObject({ status: "saved", offer: { tool: "add_application" } });
  });

  it("chat's update_application check still narrows and asks the same way", async () => {
    const apps = [
      { id: "a1", company: "Google", position: "SWE", applied_date: "2026-10-01", status: "Applied", resume_name: null, created_at: "x", deleted_at: null },
      { id: "a2", company: "Google", position: "ML Engineer", applied_date: "2026-10-02", status: "Applied", resume_name: null, created_at: "x", deleted_at: null },
    ];
    const f = fakeDb({ tables: { applications: apps } });
    const both = await TOOLS.update_application.check!({ company: "google", which: null, status: "rejected", position: null, resume_name: null }, ctxFor("google rejected", f.db));
    expect(both).toMatchObject({ status: "ambiguous" });
    const ml = await TOOLS.update_application.check!({ company: "Google", which: "ML", status: "rejected", position: null, resume_name: null }, ctxFor("Google ML rejected", f.db));
    expect(ml).toMatchObject({ status: "ready", resolved: { id: "a2", status: "Rejected" } });
  });
});

// ---- A yes is tied to exactly what was shown (confirmGate) ------------------------------------

describe("confirm tokens", () => {
  const rem = { id: uuid(90), company: "Stripe", position: "SWE", noted_date: "2026-11-20", application_id: null, created_at: "x", deleted_at: null };

  it("add_application: a yes covers only the To apply entries its question listed", async () => {
    const m = model({ application_reminders: [rem, { ...rem, id: uuid(91), noted_date: "2026-11-25" }] });
    const input = { company: "Stripe", position: "SWE", source_text: "applied to Stripe for SWE" };
    const o = await run(m, "add_application", input);
    expect(o).toMatchObject({ status: "needs_input" });
    // Meanwhile the second entry is replaced by another one, worded the same: the question's text is
    // unchanged, but the yes would close an entry the owner never saw.
    m.tables.application_reminders[1].deleted_at = "2026-11-30T12:00:00Z";
    m.tables.application_reminders.push({ ...rem, id: uuid(92), noted_date: "2026-11-29" });
    const again = await run(m, "add_application", { ...input, ...yes(o) });
    expect(again).toMatchObject({ status: "needs_input" });
    expect(again.status === "needs_input" && again.question).toMatch(/^What this would save changed since the question the owner answered, so nothing was saved\./);
    expect(m.writes()).toEqual([]);
    // A yes to the new question saves, closing exactly the entries it listed.
    const r = receipt(await run(m, "add_application", { ...input, ...yes(again) }));
    expect(r.closed_reminders).toEqual([uuid(90), uuid(92)]);
  });

  it("add_application: confirmed true without the token asks again and writes nothing", async () => {
    const m = model({ applications: [{ ...stripeApp, position: "SWE", applied_date: TODAY }] });
    const o = await run(m, "add_application", { company: "Stripe", position: "SWE", confirmed: true, source_text: "applied to Stripe for SWE" });
    expect(o.status === "needs_input" && o.question).toMatch(/^A yes needs the confirm_token/);
    expect(m.writes()).toEqual([]);
  });

  it("log_callback: a yes to one duplicate doesn't cover another", async () => {
    const cb = { id: uuid(95), company: "Ramp", kind: "OA", logical_date: TODAY, score: null, outcome: null, debrief: null, deleted_at: null };
    const m = model({ callbacks: [cb] });
    const input = { company: "Ramp", kind: "OA", source_text: "Ramp OA today" };
    const o = await run(m, "log_callback", input);
    expect(o).toMatchObject({ status: "needs_input" });
    m.tables.callbacks[0].deleted_at = "2026-11-30T12:00:00Z";
    m.tables.callbacks.push({ ...cb, id: uuid(96) });
    expect(await run(m, "log_callback", { ...input, ...yes(o) })).toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
  });

  it("log_leetcode: a yes to one problem on the redo queue doesn't log another", async () => {
    const m = model({ lc_catalog: CATALOG });
    const o = await run(m, "log_leetcode", { title: "Two Sum", redo: true, source_text: "two sum, redo it; house robber, redo it" });
    const other = await run(m, "log_leetcode", { title: "House Robber", redo: true, ...yes(o), source_text: "two sum, redo it; house robber, redo it" });
    expect(other.status === "needs_input" && other.question).toContain("This puts House Robber on the redo queue.");
    expect(m.writes()).toEqual([]);
  });
});

describe("follow-ups review round 1", () => {
  it("F2 add_application: the question names the entry it checks off, and a yes doesn't cover a replacement of it", async () => {
    const rem = { id: uuid(110), company: "Stripe", position: "SWE", noted_date: "2026-11-20", application_id: null, created_at: "x", deleted_at: null };
    const m = model({ applications: [{ ...stripeApp, position: "SWE", applied_date: TODAY }], application_reminders: [rem] });
    const input = { company: "Stripe", position: "SWE", source_text: "applied to Stripe for SWE" };
    const o = await run(m, "add_application", input);
    expect(o.status === "needs_input" && o.question).toContain('It checks off "apply to Stripe SWE" on the to-apply list.');
    // The entry is replaced by another worded the same: the question reads the same, the entry isn't.
    m.tables.application_reminders[0].deleted_at = "2026-11-30T12:00:00Z";
    m.tables.application_reminders.push({ ...rem, id: uuid(111) });
    expect(await run(m, "add_application", { ...input, ...yes(o) })).toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
  });

  it("F7 log_leetcode: a backdated redo behind a later attempt says it won't be on the queue", async () => {
    const m = model({ lc_catalog: CATALOG, leetcode_log: [attempt(120, "Two Sum", TODAY)] });
    const o = await run(m, "log_leetcode", { title: "Two Sum", redo: true, date: "2026-11-29", source_text: "two sum yesterday, redo it" });
    expect(o.status === "needs_input" && o.question).toContain("it won't be on the redo queue: a later attempt is Two Sum's latest.");
    expect(o.status === "needs_input" && o.question).not.toContain("This puts Two Sum on the redo queue.");
  });
});

describe("follow-ups review round 2", () => {
  it("F1 a yes whose question has gone is asked the plain question, not written", async () => {
    const cb = { id: uuid(130), company: "Ramp", kind: "OA", logical_date: TODAY, score: null, outcome: null, debrief: null, deleted_at: null };
    const m = model({ callbacks: [cb] });
    const input = { company: "Ramp", kind: "OA", source_text: "Ramp OA today" };
    const o = await run(m, "log_callback", input);
    // The duplicate the question was about is removed in TALOS before the owner's yes arrives.
    m.tables.callbacks[0].deleted_at = "2026-11-30T12:00:00Z";
    const again = await run(m, "log_callback", { ...input, ...yes(o) });
    expect(again.status === "needs_input" && again.question).toContain("Ask again: Log Ramp OA, Mon Nov 30?");
    expect(m.writes()).toEqual([]);
    receipt(await run(m, "log_callback", { ...input, ...yes(again) }));
    expect(m.live("callbacks")).toHaveLength(1);
  });

  it("F7 the queue's key is the catalog entry: a later as-typed attempt with the same title isn't Two Sum's latest", async () => {
    const m = model({ lc_catalog: CATALOG, leetcode_log: [attempt(131, "Two Sum", TODAY, { catalog_id: null })] });
    const o = await run(m, "log_leetcode", { title: "Two Sum", redo: true, date: "2026-11-29", source_text: "two sum yesterday, redo it" });
    expect(o.status === "needs_input" && o.question).toContain("This puts Two Sum on the redo queue.");
    receipt(await run(m, "log_leetcode", { title: "Two Sum", redo: true, date: "2026-11-29", source_text: "two sum yesterday, redo it", ...yes(o) }));
    expect(receiptless(await run(m, "list_redo_queue", {}))).toMatchObject({ items: [{ title: "Two Sum" }] });
  });

  it("F14 the token covers the difficulty and topic written: a yes for easy doesn't log hard", async () => {
    const m = model({ lc_catalog: CATALOG });
    const input = { title: "my own problem", as_typed: true, redo: true, difficulty: "easy", source_text: "my own problem, easy, redo it" };
    const o = await run(m, "log_leetcode", input);
    expect(await run(m, "log_leetcode", { ...input, difficulty: "hard", ...yes(o) })).toMatchObject({ status: "needs_input" });
    expect(await run(m, "log_leetcode", { ...input, topic: "Graphs", ...yes(o) })).toMatchObject({ status: "needs_input" });
    expect(m.writes()).toEqual([]);
    receipt(await run(m, "log_leetcode", { ...input, ...yes(o) }));
    expect(m.live("leetcode_log")[0]).toMatchObject({ difficulty: "easy", redo: true });
  });
});

// ---- The owner's statuses (application_statuses) ------------------------------------------

describe("application statuses the owner made (connector)", () => {
  /** Starting statuses with Rejected renamed Declined and Applied renamed Submitted, Offer removed, and the owner's Ghosted. */
  const statuses = () => [
    ...ownerListRows("status").map((c) =>
      c.key === "rejected" ? { ...c, name: "Declined" } : c.key === "applied" ? { ...c, name: "Submitted" } : c.key === "offer" ? { ...c, deleted_at: "x" } : c),
    { id: "status-ghosted", name: "Ghosted", key: null, position: 6, deleted_at: null },
  ];

  it("accepts a status the owner made, by name in any case", async () => {
    const m = model({ applications: [stripeApp], application_statuses: statuses() });
    const r = receipt(await run(m, "update_application_status", { company: "Stripe", status: "ghosted", source_text: "Stripe ghosted me" }));
    expect(r).toMatchObject({ from: "Interview", to: "Ghosted" });
  });

  it("a starting status's usual word is the owner's name for it now", async () => {
    const m = model({ applications: [stripeApp], application_statuses: statuses() });
    expect(receipt(await run(m, "update_application_status", { company: "Stripe", status: "rejected", source_text: "Stripe rejected me" }))).toMatchObject({ to: "Declined" });
  });

  it("a status the owner doesn't have (or removed) is refused with their list, and nothing is written", async () => {
    const m = model({ applications: [stripeApp], application_statuses: statuses() });
    for (const status of ["withdrawn", "offer"]) {
      const o = await run(m, "update_application_status", { company: "Stripe", status, source_text: `Stripe ${status}` });
      expect(o).toMatchObject({ status: "refused", code: "bad_input" });
      expect(o.status === "refused" && o.reason).toContain("Submitted, OA Stage, Interview, Declined, Ghosted");
    }
    expect(await run(m, "add_application", { company: "Ramp", position: "SWE", status: "withdrawn", source_text: "applied to Ramp for SWE, withdrawn" })).toMatchObject({ status: "refused", code: "bad_input" });
    expect(m.writes()).toEqual([]);
  });

  it("asking for a status offers the owner's live list", async () => {
    const m = model({ applications: [stripeApp], application_statuses: statuses() });
    expect(await run(m, "update_application_status", { company: "Stripe", source_text: "update Stripe" })).toMatchObject({
      status: "needs_input", options: ["Submitted", "OA Stage", "Interview", "Declined", "Ghosted"],
    });
  });

  it("a new application starts in the owner's name for Applied, and still checks off a to-apply entry", async () => {
    const m = model({
      application_statuses: statuses(),
      application_reminders: [{ id: uuid(11), company: "Figma", position: "SWE", noted_date: "2026-11-20", application_id: null, created_at: "x", deleted_at: null }],
    });
    const r = receipt(await run(m, "add_application", { company: "figma", position: "SWE", source_text: "applied to figma for SWE" }));
    expect(m.rpcs.map((x) => x.fn)).toEqual(["apply_application_reminder"]);
    expect(r.checked_off_reminder).toBe(uuid(11));
    const n = model({ application_statuses: statuses() });
    receipt(await run(n, "add_application", { company: "Ramp", position: "SWE", source_text: "applied to Ramp for SWE" }));
    expect(n.live("applications")[0]).toMatchObject({ status: "Submitted" });
  });
});
