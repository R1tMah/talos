// Two devices seeding at once: the second one fails harmlessly, and nothing is shown for it.

import { describe, expect, it } from "vitest";
import { runSeed } from "@/lib/runSeed";
import { seedPlan, SEED_MARKER } from "@/lib/seedGroups";

const plan = seedPlan({ order: ["weight", "recruiting"], groups: [], customJournalIds: [], canHave: () => true, newId: (() => { let n = 0; return () => `g${++n}`; })() });

/** A database that refuses a group whose cards are already in another one, like save_tracker_group. */
function fakeDb(saved: { order: string[]; taken: Set<string> }) {
  const calls: string[] = [];
  return {
    calls,
    db: {
      rpc: async (_fn: string, args: { p_id: string; p_member_ids: string[]; p_card_ids: string[] }) => {
        calls.push(args.p_id);
        if (args.p_member_ids.some((m) => saved.taken.has(m))) return { error: { message: "a card is already in another group" } };
        args.p_member_ids.forEach((m) => saved.taken.add(m));
        saved.order = args.p_card_ids;
        return { error: null };
      },
      from: () => ({
        upsert: (row: { card_ids: string[] }) => ({ select: () => ({ single: async () => ((saved.order = row.card_ids), { error: null }) }) }),
        select: () => ({ maybeSingle: async () => ({ data: { card_ids: saved.order }, error: null }) }),
      }),
    } as never,
  };
}

describe("runSeed", () => {
  it("saves every step, and the last order carries the marker", async () => {
    const saved = { order: [] as string[], taken: new Set<string>() };
    const { db, calls } = fakeDb(saved);
    expect(await runSeed(db, plan)).toEqual(plan.order);
    expect(calls).toHaveLength(plan.steps.length);
    expect(saved.order).toContain(SEED_MARKER);
  });

  it("the second device fails on its first step, stops, and answers the order the first one saved", async () => {
    const saved = { order: [] as string[], taken: new Set<string>() };
    expect(await runSeed(fakeDb(saved).db, plan)).toEqual(plan.order);
    const late = seedPlan({ order: ["weight", "recruiting"], groups: [], customJournalIds: [], canHave: () => true, newId: () => "other" });
    const second = fakeDb(saved);
    await expect(runSeed(second.db, late)).resolves.toEqual(plan.order);
    expect(second.calls).toEqual(["other"]);
    expect(saved.order).toEqual(plan.order);
  });

  it("answers null when even the read fails, and never throws", async () => {
    const db = { rpc: async () => ({ error: { message: "offline" } }), from: () => { throw new Error("offline"); } } as never;
    await expect(runSeed(db, plan)).resolves.toBeNull();
  });
});
