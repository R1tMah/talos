// Logging a saved meal with extras from the Nutrition tab: one write, and one Undo for all of it
// (20261221100000_meal_extras).

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToastMsg } from "@/lib/undo";

type Call = { fn: string; args: Record<string, unknown> };
const calls: Call[] = [];
let reply: (fn: string) => unknown = () => null;
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    rpc: async (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args });
      return { data: reply(fn), error: null };
    },
  }),
}));

const toasts: ToastMsg[] = [];
const win = new EventTarget();
win.addEventListener("talos:toast", (e) => toasts.push((e as CustomEvent<ToastMsg>).detail));
vi.stubGlobal("window", win);

const { nutritionApi } = await import("@/lib/nutritionData");

const saved = {
  status: "saved", action_id: "a-meal", action_ids: ["a-meal", "a-banana", "a-egg"],
  row: { id: "f1", description: "Bowl", amount: 1, unit: "bowl", calories: 250, protein_g: 6 },
  extras: [{ id: "f2" }, { id: "f3" }],
};

beforeEach(() => {
  calls.length = 0;
  toasts.length = 0;
});

describe("nutritionApi.logMeal with extras", () => {
  it("sends the extras in the meal's own call", async () => {
    reply = () => saved;
    const r = await nutritionApi.logMeal("2026-12-01", "m1", 1, [], undefined, undefined, [
      { foodId: "banana", servings: 1 }, { foodId: "egg", servings: 2 },
    ]);
    expect(r.status).toBe("saved");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      fn: "log_saved_meal",
      args: { p_meal_id: "m1", p_extras: [{ food_id: "banana", servings: 1 }, { food_id: "egg", servings: 2 }] },
    });
  });

  it("leaves p_extras out when there are none, as before", async () => {
    reply = () => ({ ...saved, action_ids: ["a-meal"], extras: [] });
    await nutritionApi.logMeal("2026-12-01", "m1", 1);
    expect(calls[0].args).not.toHaveProperty("p_extras");
  });

  it("its one Undo reverts the meal and every extra together", async () => {
    reply = () => saved;
    await nutritionApi.logMeal("2026-12-01", "m1", 1, [], undefined, undefined, [
      { foodId: "banana", servings: 1 }, { foodId: "egg", servings: 2 },
    ]);
    const undo = toasts.at(-1)?.action;
    expect(undo?.label).toBe("Undo");
    reply = () => ({ status: "done", kind: "undo", action: { table_name: "food_log", tool: "manual", before: null, after: saved.row }, redo_ids: [] });
    undo!.run();
    await vi.waitFor(() => expect(calls.at(-1)?.fn).toBe("undo_actions"));
    expect(calls.at(-1)?.args).toEqual({ p_ids: ["a-meal", "a-egg", "a-banana"], p_main: "a-meal" });
  });

  it("an extra gone from the library comes back as extra_not_found, with no Undo offered", async () => {
    reply = () => ({ status: "extra_not_found", food_id: "egg" });
    const r = await nutritionApi.logMeal("2026-12-01", "m1", 1, [], undefined, undefined, [{ foodId: "egg", servings: 1 }]);
    expect(r).toEqual({ status: "extra_not_found", foodId: "egg" });
    expect(toasts).toHaveLength(0);
  });
});
