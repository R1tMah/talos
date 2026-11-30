// The connector stamps the owner's exact words on the actions rows a call wrote (spec 2.8).

import { describe, expect, it, vi } from "vitest";
import { recordSourceText, writtenActionIds } from "@/lib/connector/mcp";
import type { ConnectorDb, ToolOutcome } from "@/lib/connector/types";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";

const saved = (receipt: Record<string, unknown>): ToolOutcome => ({
  status: "saved",
  receipt: { summary: "x", table: "food_log", row_id: "r", logical_date: "2026-11-29", action_id: null, ...receipt },
});

/** A fake client that records actions updates, or fails them. */
function fakeDb(fail?: "error" | "throw") {
  const calls: { values: unknown; ids: string[] }[] = [];
  const db = {
    from: (table: string) => {
      expect(table).toBe("actions");
      return {
        update: (values: unknown) => ({
          in: async (col: string, ids: string[]) => {
            expect(col).toBe("id");
            if (fail === "throw") throw new Error("network");
            calls.push({ values, ids });
            return { error: fail === "error" ? { message: 'column "source_text" does not exist' } : null };
          },
        }),
      };
    },
  };
  return { db: db as unknown as ConnectorDb, calls };
}

describe("connector: source_text on the actions it wrote", () => {
  it("finds the write's action and a priced food's spending action, but not the write an undo reversed", () => {
    expect(writtenActionIds(saved({ action_id: A, spending: { row_id: "s", amount: 14, action_id: B } }))).toEqual([A, B]);
    expect(writtenActionIds(saved({ action_id: A, undid_action_id: C }))).toEqual([A]);
    expect(writtenActionIds(saved({ action_id: null }))).toEqual([]);
    expect(writtenActionIds({ status: "needs_input", question: "Which?" })).toEqual([]);
    expect(writtenActionIds({ status: "refused", reason: "no" })).toEqual([]);
  });

  it("stamps the exact words on those rows", async () => {
    const { db, calls } = fakeDb();
    await recordSourceText(db, saved({ action_id: A, spending: { action_id: B } }), "chipotle bowl 650 cal $14");
    expect(calls).toEqual([{ values: { source_text: "chipotle bowl 650 cal $14" }, ids: [A, B] }]);
  });

  it("writes nothing when nothing was saved or there are no words", async () => {
    const { db, calls } = fakeDb();
    await recordSourceText(db, { status: "needs_input", question: "Which?" }, "oats");
    await recordSourceText(db, saved({ action_id: A }), "  ");
    await recordSourceText(db, saved({ action_id: A }), undefined);
    expect(calls).toEqual([]);
  });

  it("a failed stamp is logged, never thrown: the save itself already happened", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(recordSourceText(fakeDb("error").db, saved({ action_id: A }), "164")).resolves.toBeUndefined();
    await expect(recordSourceText(fakeDb("throw").db, saved({ action_id: A }), "164")).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });
});
