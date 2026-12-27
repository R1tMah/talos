// Undo of a write whose history was erased when journals were made private: the app and the
// Claude connector both say why, instead of "changed since", and nothing is restored.

import { beforeEach, describe, expect, it, vi } from "vitest";

const erased = {
  id: "a0000000-0000-4000-8000-000000000001", tool: "mcp:add_journal_entry", table_name: "notes", row_id: "n0000000-0000-4000-8000-000000000001",
  before: null, after: { kind: "personal", body: null, title: null, private_erased: true }, undone_at: null, created_at: "2026-12-20T12:00:00Z",
};
const state = vi.hoisted(() => ({ rpcs: [] as string[] }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    rpc: async (fn: string) => {
      state.rpcs.push(fn);
      return { data: { status: "conflict", action: erased }, error: null };
    },
  }),
}));

const { undo, onToast } = await import("@/lib/undo");
const { undoLastTool } = await import("@/lib/connector/undo");
const { HISTORY_ERASED_TEXT } = await import("@/lib/HISTORY_ERASED_TEXT");

beforeEach(() => {
  state.rpcs = [];
  vi.stubGlobal("window", new EventTarget());
});

describe("Undo of an erased write", () => {
  it("the app says the history was erased", async () => {
    const toasts: string[] = [];
    onToast((t) => toasts.push(t.text));
    expect(await undo(erased.id)).toEqual({ status: "conflict" });
    expect(toasts).toEqual([HISTORY_ERASED_TEXT]);
  });

  it("the connector refuses before calling undo_action", async () => {
    const rpcs: string[] = [];
    const meta = { ...erased, note_kind: "personal", food_log_id: null, prior_id: null, finance_id: null };
    const q = (row: unknown) => {
      const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: row, error: null }), single: async () => ({ data: row, error: null }) };
      return chain;
    };
    let reads = 0;
    const db = { from: () => q(reads++ === 0 ? meta : erased), rpc: async (fn: string) => (rpcs.push(fn), { data: null, error: null }) };
    const out = await undoLastTool.run(db as never, { which: erased.id, source_text: "undo that" }, { now: new Date() } as never);
    expect(out).toMatchObject({ status: "refused", reason: HISTORY_ERASED_TEXT, code: "history_erased" });
    expect(rpcs).toEqual([]);
  });
});
