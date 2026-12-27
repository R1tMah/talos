import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@anthropic-ai/sdk", async () => (await import("../helpers/model")).sdkMock);

const clientState = vi.hoisted(() => ({
  journals: [] as { id: string; name: string; position: number; deleted_at: string | null }[],
  rpcs: [] as { fn: string; args: Record<string, unknown> }[],
}));

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({
        is: () => ({
          order: () => ({
            order: async () => ({
              data: clientState.journals.filter((j) => j.deleted_at == null).sort((a, b) => a.position - b.position),
              error: null,
            }),
          }),
        }),
      }),
    }),
    rpc: async (fn: string, args: Record<string, unknown>) => {
      clientState.rpcs.push({ fn, args });
      if (fn === "add_journal") {
        const name = String(args.p_name ?? "").trim();
        if (!name || name.length > 40 || /[:\r\n]/.test(name)) return { data: { status: "invalid", detail: "Invalid" }, error: null };
        if (["personal", "work", "content", "leetcode"].includes(name.toLowerCase())) {
          return { data: { status: "reserved", detail: `"${name}" is already used by another tab or command.` }, error: null };
        }
        if (clientState.journals.some((j) => j.deleted_at == null && j.name.toLowerCase() === name.toLowerCase())) {
          return { data: { status: "conflict", detail: `You already have a "${name}" journal.` }, error: null };
        }
        const row = { id: `j-${clientState.journals.length + 1}`, name, position: clientState.journals.length + 1, deleted_at: null };
        clientState.journals.push(row);
        return { data: { status: "saved", row: { id: row.id, name: row.name }, action_id: `act-j-${row.id}` }, error: null };
      }
      if (fn === "rename_journal") {
        const j = clientState.journals.find((x) => x.id === args.p_id && x.deleted_at == null);
        if (!j) return { data: { status: "not_found" }, error: null };
        const name = String(args.p_name ?? "").trim();
        if (clientState.journals.some((x) => x.id !== j.id && x.deleted_at == null && x.name.toLowerCase() === name.toLowerCase())) {
          return { data: { status: "conflict", detail: `You already have a "${name}" journal.` }, error: null };
        }
        j.name = name;
        return { data: { status: "saved", row: { id: j.id, name: j.name }, action_id: `act-ren-${j.id}` }, error: null };
      }
      if (fn === "remove_journal") {
        const j = clientState.journals.find((x) => x.id === args.p_id && x.deleted_at == null);
        if (!j) return { data: { status: "not_found" }, error: null };
        j.deleted_at = "2026-12-13T00:00:00Z";
        return { data: { status: "saved", row: { id: j.id, name: j.name, deleted_at: j.deleted_at }, action_id: `act-del-${j.id}` }, error: null };
      }
      return { data: null, error: { message: "unknown rpc" } };
    },
  }),
}));

import { describeAction } from "@/lib/actionText";
import { tabOf } from "@/lib/agent/archive";
import { preRoute, run } from "@/lib/agent/run";
import { withOwnerLists } from "@/lib/agent/withOwnerLists";
import { MODEL_TOOLS } from "@/lib/agent/tools";
import { writeJournalEntryTool } from "@/lib/connector/customJournals";
import { addJournalEntryTool } from "@/lib/connector/journal";
import { toolsFor } from "@/lib/connector/toolsFor";
import { undoLastTool } from "@/lib/connector/undo";
import { matchCustomJournalPrefix, RESERVED_JOURNAL_NAMES, validateJournalName, type CustomJournal } from "@/lib/journals";
import { journalsApi } from "@/lib/journalsData";
import { OWNER_ID } from "@/lib/ownerId";
import { ARCHIVABLE, CHAT_TABS, ONCE_IN_A_WHILE } from "@/lib/tabs";
import { onToast } from "@/lib/undo";
import { budgetOf, ctxFor, fakeDb, proposals } from "../helpers/fakeDb";
import { model } from "../helpers/model";

const CUSTOMS: CustomJournal[] = [
  { id: "11111111-1111-4111-8111-111111111111", name: "Gratitude" },
  { id: "22222222-2222-4222-8222-222222222222", name: "Book" },
  { id: "33333333-3333-4333-8333-333333333333", name: "Book notes" },
];

describe("custom journal name validation and collision checks", () => {
  it("accepts valid names and trims outer whitespace", () => {
    expect(validateJournalName("  Dreams  ", CUSTOMS)).toEqual({ ok: true, name: "Dreams" });
    expect(validateJournalName("Self-care", CUSTOMS)).toEqual({ ok: true, name: "Self-care" });
  });

  it("refuses blank, overlong, and colon-containing names", () => {
    expect(validateJournalName("   ", CUSTOMS).ok).toBe(false);
    expect(validateJournalName("a".repeat(41), CUSTOMS).ok).toBe(false);
    expect(validateJournalName("dreams: night", CUSTOMS).ok).toBe(false);
  });

  it("refuses every built-in tab key/label, prefix, and alias", () => {
    for (const t of [...ARCHIVABLE, ...CHAT_TABS, ...ONCE_IN_A_WHILE]) {
      expect(RESERVED_JOURNAL_NAMES.has(t.key.toLowerCase()), t.key).toBe(true);
      expect(RESERVED_JOURNAL_NAMES.has(t.label.toLowerCase()), t.label).toBe(true);
    }
    for (const word of [
      "Personal", "Work Journal", "work", "journal", "diary", "content", "Content idea",
      "talos", "add to talos", "eod", "weight", "food", "leetcode", "lc", "runs", "spending",
    ]) {
      const res = validateJournalName(word, CUSTOMS);
      expect(res.ok, word).toBe(false);
    }
  });

  it("refuses duplicate live custom journals case-insensitively, but allows keeping own name on rename", () => {
    expect(validateJournalName("gratitude", CUSTOMS)).toMatchObject({ ok: false });
    expect(validateJournalName("gratitude", CUSTOMS, CUSTOMS[0].id)).toEqual({ ok: true, name: "gratitude" });
  });
});

describe("custom journal CRUD via journalsApi", () => {
  let toasts: string[] = [];
  let stopToast = () => {};

  beforeEach(() => {
    vi.stubGlobal("window", new EventTarget());
    clientState.journals = [];
    clientState.rpcs = [];
    toasts = [];
    stopToast = onToast((t) => toasts.push(t.text));
  });

  afterEach(() => {
    stopToast();
    vi.unstubAllGlobals();
  });

  it("creates, renames, and soft-deletes custom journals and emits dataChanged + undo toasts", async () => {
    let changes = 0;
    window.addEventListener("talos:data-changed", () => { changes++; });

    const created = await journalsApi.add("Dreams");
    expect(created).toMatchObject({ status: "saved", row: { name: "Dreams" } });
    if (created.status !== "saved") throw new Error("expected saved");

    expect(await journalsApi.add("dreams")).toMatchObject({ status: "conflict" });
    expect(await journalsApi.add("Personal")).toMatchObject({ status: "reserved" });

    const renamed = await journalsApi.rename(created.row.id, "Lucid Dreams");
    expect(renamed).toMatchObject({ status: "saved", row: { id: created.row.id, name: "Lucid Dreams" } });

    const removed = await journalsApi.remove(created.row.id);
    expect(removed).toMatchObject({ status: "saved" });
    expect(clientState.journals[0].deleted_at).not.toBeNull();
    expect(changes).toBe(3);
    expect(toasts).toEqual([
      'Saved: journal "Dreams"',
      'Saved: journal "Lucid Dreams"',
      'Deleted: journal "Lucid Dreams"',
    ]);
  });
});

describe("chat prefix routing, no-AI mode, and model add_note", () => {
  beforeEach(() => model.reset());

  it("matches longest custom journal prefix first and preserves verbatim body", () => {
    const m = matchCustomJournalPrefix("Book notes:   chapter 4\n  great quote  ", CUSTOMS);
    expect(m).toEqual({ journal: CUSTOMS[2], body: "chapter 4\n  great quote  " });
    expect(matchCustomJournalPrefix("Book: chapter 1", CUSTOMS)?.journal.id).toBe(CUSTOMS[1].id);
  });

  it("logs custom journal prefix messages with no model call", async () => {
    const f = fakeDb();
    const res = await run(
      ctxFor("gratitude:   slept well\n  coffee outside  ", f.db, { customJournals: CUSTOMS }),
      0.85,
      proposals().propose,
    );
    expect(res.route).toBe("rule");
    expect(model.requests).toHaveLength(0);
    expect(f.writes()[0]).toMatchObject({
      fn: "add_note",
      args: {
        p_kind: "custom",
        p_journal_id: CUSTOMS[0].id,
        p_body: "slept well\n  coffee outside  ",
      },
    });
    expect(res.cards[0]).toMatchObject({ kind: "saved", label: "Gratitude: slept well\n  coffee outside  " });
  });

  it("logs custom journal prefix messages in no-AI mode (Quick log) with no model call", async () => {
    const f = fakeDb({
      rpc: { api_budget: () => budgetOf({ user_id: "friend", owner: false, ai_enabled: false }) },
    });
    const res = await run(
      ctxFor("book notes: Designing Data-Intensive Applications", f.db, { customJournals: CUSTOMS }),
      0.85,
      proposals().propose,
    );
    expect(res.route).toBe("rule");
    expect(model.requests).toHaveLength(0);
    expect(res.cards[0]).toMatchObject({ kind: "saved", label: "Book notes: Designing Data-Intensive Applications" });
    expect(f.writes()[0]).toMatchObject({
      fn: "add_note",
      args: { p_kind: "custom", p_journal_id: CUSTOMS[2].id, p_body: "Designing Data-Intensive Applications" },
    });
  });

  it("does not treat custom journals as archived personal tab", async () => {
    const f = fakeDb();
    expect(tabOf("add_note", { kind: "Gratitude" })).toBeNull();
    expect(tabOf("add_note", { kind: "custom" })).toBeNull();
    expect(tabOf("add_note", { kind: "personal" })).toBe("personal");
    const res = await run(
      ctxFor("gratitude: sunny walk", f.db, { customJournals: CUSTOMS, archived: new Set(["personal"]) }),
      0.85,
      proposals().propose,
    );
    expect(res.cards[0]).toMatchObject({ kind: "saved" });
  });

  it("rejects empty body after a custom journal prefix without calling a model", async () => {
    const f = fakeDb();
    const res = await run(ctxFor("gratitude:   ", f.db, { customJournals: CUSTOMS }), 0.85, proposals().propose);
    expect(model.requests).toHaveLength(0);
    expect(f.writes()).toEqual([]);
    expect(res.cards[0]).toMatchObject({ kind: "failed", detail: "The note is empty." });
  });

  it("keeps built-in prefixes and preRoute unchanged", () => {
    const f = fakeDb();
    expect(preRoute(ctxFor("personal: called mom", f.db, { customJournals: CUSTOMS }))?.[0]).toMatchObject({
      name: "add_note",
      input: { kind: "personal" },
    });
    expect(preRoute(ctxFor("work journal: fixed bug", f.db, { customJournals: CUSTOMS }))?.[0]).toMatchObject({
      name: "add_note",
      input: { kind: "journal" },
    });
  });

  it("injects custom journal names into add_note schema and handles model calls naming a custom journal", async () => {
    const tools = withOwnerLists(MODEL_TOOLS, { customJournals: CUSTOMS });
    const addNoteTool = tools.find((t) => t.name === "add_note")!;
    const kindProp = (addNoteTool.input_schema.properties as Record<string, { enum: string[] }>).kind;
    expect(kindProp.enum).toEqual(["content", "journal", "personal", "talos", "Gratitude", "Book", "Book notes"]);

    model.toolCalls({ name: "add_note", input: { kind: "gratitude", text: "grateful for quiet mornings", confidence: 0.95 } });
    const f = fakeDb();
    const res = await run(
      ctxFor("Today I felt really grateful for quiet mornings.", f.db, { customJournals: CUSTOMS }),
      0.85,
      proposals().propose,
    );
    expect(model.requests).toHaveLength(1);
    const userContent = String((model.requests[0].messages as { content: string }[])[0].content);
    expect(userContent).toContain("Custom journals: Gratitude, Book, Book notes");
    expect(f.writes()[0]).toMatchObject({
      fn: "add_note",
      args: { p_kind: "custom", p_journal_id: CUSTOMS[0].id, p_body: "grateful for quiet mornings" },
    });
    expect(res.cards[0]).toMatchObject({ kind: "saved", label: "Gratitude: grateful for quiet mornings" });
  });
});

describe("connector custom journal tools", () => {
  const TZ = "America/New_York";
  const NOW = new Date("2026-12-13T17:00:00Z");

  function connectorModel(seed: { journals?: { id: string; name: string; position: number; deleted_at: string | null }[]; notes?: Record<string, unknown>[] } = {}) {
    const tables: Record<string, Record<string, unknown>[]> = {
      settings: [{ id: 1, timezone: TZ }],
      journals: seed.journals ?? CUSTOMS.map((j, i) => ({ ...j, position: i + 1, deleted_at: null })),
      notes: seed.notes ?? [],
      actions: [],
    };
    let seq = 0;
    const nextUuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
    const db = {
      from: (table: string) => {
        let rows = [...(tables[table] ?? [])];
        let cols = "*";
        const b: Record<string, unknown> = {};
        const chain = (fn: (xs: Record<string, unknown>[]) => Record<string, unknown>[]) => ((rows = fn(rows)), b);
        const project = (r: Record<string, unknown>) => {
          if (cols === "*") return r;
          const o: Record<string, unknown> = {};
          for (const c of cols.split(",").map((s) => s.trim())) {
            const m = c.match(/^(\w+):(\w+)->>(\w+)$/);
            if (m) {
              const v = (r[m[2]] as Record<string, unknown> | null)?.[m[3]];
              o[m[1]] = v == null ? null : String(v);
            } else {
              o[c] = r[c];
            }
          }
          return o;
        };
        Object.assign(b, {
          select: (c = "*") => ((cols = c), b),
          eq: (c: string, v: unknown) => chain((xs) => xs.filter((r) => r[c] === v)),
          is: (c: string, v: unknown) => chain((xs) => xs.filter((r) => (v === null ? r[c] == null : r[c] === v))),
          in: (c: string, vs: unknown[]) => chain((xs) => xs.filter((r) => vs.includes(r[c]))),
          order: (c: string, o?: { ascending?: boolean }) =>
            chain((xs) => [...xs].sort((a, z) => (String(a[c]) < String(z[c]) ? -1 : String(a[c]) > String(z[c]) ? 1 : 0) * (o?.ascending === false ? -1 : 1))),
          limit: (n: number) => chain((xs) => xs.slice(0, n)),
          range: (a: number, z: number) => chain((xs) => xs.slice(a, z + 1)),
          single: async () => (rows[0] ? { data: project(rows[0]), error: null } : { data: null, error: { message: "not found" } }),
          maybeSingle: async () => ({ data: rows[0] ? project(rows[0]) : null, error: null }),
          then: (r: (v: unknown) => void) => r({ data: rows.map(project), error: null }),
        });
        return b;
      },
      rpc: async (fn: string, args: Record<string, unknown> = {}) => {
        if (fn === "private_journal_public_key") return { data: null, error: null };
        if (fn === "add_note") {
          const row = {
            id: nextUuid(),
            created_at: NOW.toISOString(),
            kind: args.p_kind,
            journal_id: args.p_journal_id ?? null,
            logical_date: args.p_date,
            body: args.p_body,
            deleted_at: null,
          };
          tables.notes.push(row);
          const act = {
            id: nextUuid(),
            tool: args.p_tool ?? "manual",
            table_name: "notes",
            row_id: row.id,
            before: null,
            after: { ...row },
            undone_at: null,
            reverts: null,
            created_at: new Date(NOW.getTime() + seq * 1000).toISOString(),
          };
          tables.actions.push(act);
          return { data: { status: "saved", row, action_id: act.id }, error: null };
        }
        if (fn === "undo_action") {
          const act = tables.actions.find((a) => a.id === args.p_action_id && a.undone_at == null);
          if (!act) return { data: { status: "not_found" }, error: null };
          const row = tables.notes.find((n) => n.id === act.row_id)!;
          row.deleted_at = NOW.toISOString();
          act.undone_at = NOW.toISOString();
          return { data: { status: "done", kind: "undo", action: act, redo_id: nextUuid() }, error: null };
        }
        return { data: null, error: { message: `unexpected rpc ${fn}` } };
      },
    } as unknown as Parameters<typeof writeJournalEntryTool.run>[0];
    return { db, tables };
  }

  it("toolsFor attaches the user's live custom journal names to write_journal_entry, and offers no journal reader", async () => {
    const svc = {
      from: (table: string) => {
        const b: Record<string, unknown> = {
          select: () => b,
          eq: () => b,
          is: () => b,
          order: () => b,
          maybeSingle: async () => ({ data: null, error: null }),
          single: async () => ({ data: { archived_tabs: [] }, error: null }),
          then: (r: (v: unknown) => void) => r({ data: table === "journals" ? CUSTOMS : [], error: null }),
        };
        return b;
      },
      rpc: async () => ({ data: { tables: {}, functions: [] }, error: null }),
    };
    const tools = await toolsFor(OWNER_ID, () => svc as never);
    const w = tools.find((t) => t.name === "write_journal_entry")!;
    expect((w.inputSchema.properties as Record<string, { enum?: string[] }>).journal.enum).toEqual(["Gratitude", "Book", "Book notes"]);
    expect(w.description).toContain("Available custom journals: Gratitude, Book, Book notes.");
    const journalTools = tools.filter((t) => /journal/i.test(`${t.name} ${t.title}`));
    expect(journalTools.map((t) => t.name).sort()).toEqual(["add_journal_entry", "write_journal_entry"]);
    for (const t of journalTools) expect(t.annotations.readOnlyHint, t.name).toBe(false);
  });

  it("write_journal_entry saves verbatim words without echoing them, and undo_last undoes by action_id only", async () => {
    const m = connectorModel();
    const writeOut = await writeJournalEntryTool.run(
      m.db,
      { journal: "gratitude", text: "quiet morning coffee", source_text: "add to gratitude: quiet morning coffee" },
      { now: NOW },
    );
    expect(writeOut).toMatchObject({ status: "saved", receipt: { table: "notes", journal: "Gratitude" } });
    expect(JSON.stringify(writeOut)).not.toContain("quiet morning coffee");
    if (writeOut.status !== "saved") throw new Error("expected saved");
    expect(writeOut.receipt.summary).toContain("can't be read back");
    expect(m.tables.notes.find((n) => n.id === writeOut.receipt.row_id)).toMatchObject({ body: "quiet morning coffee", logical_date: "2026-12-13" });

    const workOut = await addJournalEntryTool.run(m.db, { journal: "work", text: "shipped the parser", source_text: "work journal: shipped the parser" }, { now: NOW });
    expect(workOut).toMatchObject({ status: "saved", receipt: { journal: "work" } });
    expect(JSON.stringify(workOut)).not.toContain("shipped the parser");
    if (workOut.status !== "saved") throw new Error("expected saved");
    expect(workOut.receipt.summary).toContain("can't be read back");

    // 'last' skips custom journal entries; by action_id undoes it without exposing text.
    const lastUndo = await undoLastTool.run(m.db, { which: "last", source_text: "undo" }, { now: NOW });
    expect(lastUndo).toMatchObject({ status: "refused", code: "nothing" });
    const byIdUndo = await undoLastTool.run(m.db, { which: writeOut.receipt.action_id, source_text: "undo that" }, { now: NOW });
    expect(byIdUndo).toMatchObject({ status: "saved", receipt: { summary: "Undid: logged custom journal entry." } });
    expect(JSON.stringify(byIdUndo)).not.toContain("quiet morning coffee");
  });

  it("refuses built-in journals on custom tools, asks when omitted, and leaves add_journal_entry unchanged", async () => {
    const m = connectorModel();
    expect(await writeJournalEntryTool.run(m.db, { text: "hello", source_text: "hello" }, { now: NOW })).toEqual({
      status: "needs_input",
      question: "Which custom journal?",
      options: ["Gratitude", "Book", "Book notes"],
    });
    expect(await writeJournalEntryTool.run(m.db, { journal: "work", text: "hello", source_text: "hello" }, { now: NOW })).toMatchObject({
      status: "refused",
      code: "use_add_journal_entry",
    });
    expect(await writeJournalEntryTool.run(m.db, { journal: "Missing", text: "hello", source_text: "hello" }, { now: NOW })).toMatchObject({
      status: "refused",
      code: "unknown_journal",
    });
    expect(await addJournalEntryTool.run(m.db, { journal: "work", text: "shipped", source_text: "work journal: shipped" }, { now: NOW })).toMatchObject({
      status: "saved",
      receipt: { journal: "work" },
    });

    const empty = connectorModel({ journals: [] });
    expect(await writeJournalEntryTool.run(empty.db, { text: "hello", source_text: "hello" }, { now: NOW })).toMatchObject({
      status: "refused",
      code: "no_custom_journals",
    });
  });

  it("describes journals and custom notes actions cleanly", () => {
    expect(describeAction({
      id: "a1", tool: "manual", table_name: "journals", before: null, after: { name: "Gratitude" },
    })).toBe('logged journal "Gratitude"');
    expect(describeAction({
      id: "a2", tool: "manual", table_name: "notes", before: null, after: { kind: "custom", body: "secret" },
    })).toBe("logged custom journal entry");
  });
});
