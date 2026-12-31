// The end-of-season recap: the owner's simulation writes nothing, the real choices write what
// they say, the screen shows the user's words verbatim and nothing else about them, and the
// figures are counts and start → end values from trackers that have something.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Every Supabase call (a read too) is recorded, as are fetches.
const calls = vi.hoisted(() => ({ list: [] as string[] }));
const note = (what: string) => {
  calls.list.push(what);
  return Promise.resolve({ data: { status: "saved" }, error: null });
};
const chain = (path: string): unknown =>
  new Proxy(() => {}, { get: (_, k) => (k === "then" ? undefined : chain(`${path}.${String(k)}`)), apply: (_t, _s, args) => note(`${path}(${JSON.stringify(args)})`) });
vi.mock("@/utils/supabase/client", () => ({ createClient: () => chain("supabase") }));
vi.mock("@/lib/undo", () => ({ dataChanged: () => {}, announceWrite: () => {}, useDataChanged: () => {} }));
vi.stubGlobal("fetch", vi.fn((url: unknown) => note(`fetch ${url}`)));
const owner = vi.hoisted(() => ({ current: true as boolean | null }));
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => owner.current }));
const replaced = vi.hoisted(() => ({ list: [] as string[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: (p: string) => replaced.list.push(p), push() {} }) }));

import { SeasonRecap } from "@/components/SeasonRecap";
import { logicalToday } from "@/lib/date";
import { loadSeasonFigures } from "@/lib/seasonEnd/loadSeasonFigures";
import { previewRecapActions } from "@/lib/seasonEnd/previewRecapActions";
import { realRecapActions } from "@/lib/seasonEnd/realRecapActions";
import type { Season } from "@/lib/seasonsData";

const fall: Season = {
  id: "s1", position: 2, name: "Fall 2026", plan: "Run three times a week.\nCall home on Sundays.",
  startsOn: "2026-09-01", endsOn: "2026-12-20",
  notes: [
    { id: "n1", date: "2026-10-01", label: null, body: "Knee is sore, slowing down." },
    { id: "n2", date: "2026-12-21", label: "Review", body: "A closing review." },
  ],
};

beforeEach(() => {
  calls.list.length = 0;
  replaced.list.length = 0;
  owner.current = true;
});

describe("the owner's simulation", () => {
  it("writes nothing and navigates nowhere, whatever is chosen, and says what each would do", async () => {
    const said: string[] = [];
    const a = previewRecapActions((t) => said.push(t));
    await a.markSeen(fall);
    expect(await a.saveReview(fall, "It went fine.")).toBe(true);
    a.leave("/tabs/long-term", "open Seasons");
    expect(await a.extend(fall, "2099-01-01")).toBe("saved");
    a.leave("/tabs/long-term", "open Seasons");
    a.leave("/tabs/long-term/new?from=seasons&rewrite=s1", "open the new season form");
    await a.saveReview(fall, "  ");
    a.leave("/tabs/long-term", "open Seasons");
    expect(calls.list).toEqual([]);
    expect(replaced.list).toEqual([]);
    expect(said[0]).toMatch(/^Would save your review as .*"Review" update on Fall 2026\. Would mark the recap seen.* and open Seasons\. Nothing was saved\.$/);
    expect(said[1]).toContain("Would move Fall 2026's end to Jan 1, 2099, so it's no longer ended");
    expect(said[2]).toBe("Would mark the recap seen, so it doesn't open again on its own, and open the new season form. Nothing was saved.");
    expect(said[3]).toMatch(/^An empty review saves nothing\./);
  });

  it("sends anyone but the owner home", async () => {
    owner.current = false;
    const { SeasonEndPreview } = await import("@/components/SeasonEndPreview");
    expect(renderToStaticMarkup(createElement(SeasonEndPreview))).not.toContain("Walk the recap");
  });
});

describe("the real choices", () => {
  it("mark the recap seen for the season's end date, save the review, move the end date", async () => {
    const went: string[] = [];
    const a = realRecapActions((p) => went.push(p));
    await a.markSeen(fall);
    await a.saveReview(fall, "It went fine.");
    await a.extend(fall, "2027-01-15");
    a.leave("/tabs", "go back");
    // sealForDevice reads the session to see whether private journals are on: a read, not a write.
    expect(calls.list.filter((c) => c.startsWith("supabase.rpc"))).toEqual([
      'supabase.rpc(["mark_season_recap_seen",{"p_season_id":"s1","p_ends_on":"2026-12-20"}])',
      `supabase.rpc(["add_season_note",{"p_season_id":"s1","p_date":"${logicalToday()}","p_label":"Review","p_body":"It went fine."}])`,
      'supabase.rpc(["set_season_dates",{"p_id":"s1","p_starts":"2026-09-01","p_ends":"2027-01-15"}])',
    ]);
    expect(went).toEqual(["/tabs"]);
  });

  it("stamp nothing for a season with no end date", async () => {
    await realRecapActions(() => {}).markSeen({ ...fall, endsOn: null });
    expect(calls.list).toEqual([]);
  });
});

describe("the recap screen", () => {
  it("opens on the season's name, dates and ended tag, with no verdict", () => {
    const html = renderToStaticMarkup(createElement(SeasonRecap, { season: fall, current: true, actions: previewRecapActions(() => {}), back: "/tabs", backWhat: "go back" }));
    expect(html).toContain("Fall 2026");
    expect(html).toContain("Sep 1 – Dec 20, 2026");
    expect(html).toMatch(/Ended Dec 20(, 2026)?/);
    for (const word of ["crushed", "goal met", "%", "score", "streak", "great job"]) expect(html.toLowerCase()).not.toContain(word);
  });
});

describe("loadSeasonFigures", () => {
  type Res = { data?: unknown; error?: unknown; count?: number | null };
  const fakeDb = (r: Record<string, Res>) => {
    const q = (key: string) => {
      const out: Record<string, unknown> = {};
      for (const m of ["select", "is", "gte", "lte", "eq"]) out[m] = () => out;
      out.single = async () => r[key];
      out.then = (ok: (v: unknown) => unknown) => Promise.resolve(r[key]).then(ok);
      return out;
    };
    return { from: (t: string) => q(t), rpc: async (fn: string) => r[fn] } as unknown as Parameters<typeof loadSeasonFigures>[0];
  };
  const base: Record<string, Res> = {
    settings: { data: { archived_tabs: ["leetcode"] }, error: null },
    connector_daily_weights: { data: [{ logical_date: "2026-12-20", weight_lb: 166.8 }, { logical_date: "2026-09-02", weight_lb: 171.2 }, { logical_date: "2026-10-01", weight_lb: 169 }], error: null },
    connector_period: { data: { rows: [{ food_days: 20, workouts: 9 }, { food_days: 14, workouts: null }] }, error: null },
    runs: { count: 0, error: null },
    applications: { count: 24, error: null },
    leetcode_log: { count: 40, error: null },
  };

  it("gives counts and first → last, only for trackers with entries that aren't archived", async () => {
    const out = await loadSeasonFigures(fakeDb(base), "2026-09-01", "2026-12-20");
    expect(out).toEqual({
      failed: false,
      figures: [
        { key: "weight", text: "3 weigh-ins · 171.2 → 166.8 lb" },
        { key: "nutrition", text: "34 days of food logged" },
        { key: "lifts", text: "9 workouts" },
        { key: "applications", text: "24 applications" },
      ],
    });
  });

  it("says when a read failed and keeps the rest", async () => {
    const out = await loadSeasonFigures(fakeDb({ ...base, connector_period: { data: null, error: { message: "x" } } }), "2026-09-01", "2026-12-20");
    expect(out.failed).toBe(true);
    expect(out.figures.map((f) => f.key)).toEqual(["weight", "applications"]);
  });
});
