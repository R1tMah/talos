// The tabs step's save over a fake Supabase client: exactly the picked tabs are shown, the
// rest archived, and the picks remembered for the first-log examples and a return.

import { beforeEach, describe, expect, it, vi } from "vitest";

const rpcs: { fn: string; args: Record<string, unknown> }[] = [];
let answer: (fn: string, args: Record<string, unknown>) => { data: unknown; error: unknown };
const changed = vi.fn();

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    rpc: async (fn: string, args: Record<string, unknown>) => {
      rpcs.push({ fn, args });
      return answer(fn, args);
    },
  }),
}));
vi.mock("@/lib/undo", () => ({ dataChanged: () => changed() }));

import { saveStartingTabs } from "@/lib/onboarding/saveStartingTabs";
import { startingPicks } from "@/lib/onboarding/startingPicks";
import { ARCHIVABLE } from "@/lib/tabs";

beforeEach(() => {
  rpcs.length = 0;
  changed.mockClear();
  answer = () => ({ data: { status: "saved" }, error: null });
});

const archivedBy = () =>
  Object.fromEntries(rpcs.filter((r) => r.fn === "set_tab_archived").map((r) => [r.args.p_tab, r.args.p_archived]));

describe("saveStartingTabs", () => {
  it("shows exactly the picked tabs and archives every other archivable one", async () => {
    expect(await saveStartingTabs(["runs", "personal"])).toBe(true);
    const archived = archivedBy();
    expect(Object.keys(archived).sort()).toEqual(ARCHIVABLE.map((t) => t.key).sort());
    for (const [tab, a] of Object.entries(archived)) expect(a).toBe(tab !== "runs" && tab !== "personal");
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("remembers the picks first, then Weight and Nutrition", async () => {
    await saveStartingTabs(["runs", "personal"]);
    const saved = rpcs.find((r) => r.fn === "update_onboarding");
    expect(saved?.args.p_changes).toEqual({ tabs: ["runs", "personal", "weight", "nutrition"] });
  });

  it("says so, and remembers nothing, when a tab didn't save", async () => {
    answer = (fn, args) => (fn === "set_tab_archived" && args.p_tab === "runs" ? { data: null, error: new Error("x") } : { data: { status: "saved" }, error: null });
    expect(await saveStartingTabs(["runs"])).toBe(false);
    expect(rpcs.some((r) => r.fn === "update_onboarding")).toBe(false);
  });
});

describe("startingPicks", () => {
  it("starts a first visit with no optional picks when no answers exist (Long Term is always on)", () => {
    expect(startingPicks([])).toEqual([]);
  });
  it("brings back the last picks, without the always-on tabs", () => {
    expect(startingPicks(["runs", "personal", "weight", "nutrition"]).sort()).toEqual(["personal", "runs"]);
  });
});
