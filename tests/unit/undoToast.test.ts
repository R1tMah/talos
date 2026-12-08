// Chat's Undo button (lib/undo.ts): what its toast says for the conflicts undo_action explains
// with a detail. food_in_meal (20261208130000_undo_food_in_meal.sql): a saved food a live saved
// meal lists as an ingredient isn't removed, and the toast names the meals.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const g = vi.hoisted(() => ({ out: null as unknown, calls: [] as unknown[] }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    rpc: async (fn: string, args: unknown) => (g.calls.push([fn, args]), { data: g.out, error: null }),
  }),
}));

const { mealsUsing, onToast, undo } = await import("@/lib/undo");

type Toast = { text: string; tone?: string; action?: unknown };
let toasts: Toast[] = [];
let off = () => {};

beforeEach(() => {
  vi.stubGlobal("window", new EventTarget());
  toasts = [];
  g.calls = [];
  off = onToast((t) => toasts.push(t));
});
afterEach(() => {
  off();
  vi.unstubAllGlobals();
});

const FOOD_ACTION = { id: "a1", tool: "manual", table_name: "foods", before: null, after: { id: "f1", name: "Egg" } };

describe("chat's Undo toast", () => {
  it("food_in_meal names the saved meals that use the food, as an error, and it's a conflict", async () => {
    g.out = { status: "conflict", detail: "food_in_meal", meals: ["Usual bowl", "Wrap"], action: FOOD_ACTION };
    expect(await undo("a1")).toEqual({ status: "conflict" });
    expect(toasts).toEqual([{ text: "That food is an ingredient in Usual bowl and Wrap, so it wasn't removed.", tone: "error" }]);
  });

  it("one meal, and three", () => {
    expect(mealsUsing(["Usual bowl"])).toBe("That food is an ingredient in Usual bowl");
    expect(mealsUsing(["A", "B", "C"])).toBe("That food is an ingredient in A, B and C");
    expect(mealsUsing(null)).toBe("That food is an ingredient in a saved meal");
  });

  it("a plain conflict still says the entry changed since", async () => {
    g.out = { status: "conflict", action: FOOD_ACTION };
    expect(await undo("a1")).toEqual({ status: "conflict" });
    expect(toasts).toEqual([{ text: "That entry changed since, so it wasn't undone.", tone: "error" }]);
  });

  it("day_taken is unchanged", async () => {
    g.out = { status: "conflict", detail: "day_taken", action: { ...FOOD_ACTION, table_name: "weights" } };
    await undo("a1");
    expect(toasts).toEqual([{ text: "That day already has another weight, so it wasn't brought back.", tone: "error" }]);
  });
});
