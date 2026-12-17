// What each Home card shows by default, how a group's card inherits from its members, and that
// a picked order is kept for both, with the older per-member group shape still read as before.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cardStats } from "@/lib/cardStats";
import { customJournalCard } from "@/lib/customJournalCard";
import { defaultGroupStats } from "@/lib/defaultGroupStats";
import { groupStats } from "@/lib/groupStats";
import { HOME_CARDS, pickRows, shownRows } from "@/lib/homeCards";
import { keepMemberRows } from "@/lib/keepMemberRows";
import { readGroupRows } from "@/lib/readGroupRows";

const refs = (stats: { card: string; key: string }[]) => stats.map((s) => `${s.card}.${s.key}`);
// A member's own card shows its default rows (Home passes the user's real ones).
const defaultsOf = (card: string) => cardStats(card).filter((r) => r.on).map((r) => r.key);

describe("each card's defaults", () => {
  it("say something about the user's life: Weight, Food log, Applications, Callbacks, journals", () => {
    const big = (card: string) => cardStats(card).find((r) => r.headline)?.key;
    expect([big("weight"), ...shownRows("weight", null)]).toEqual(["latest", "thisWeek", "lastWeek"]);
    expect([big("nutrition"), ...shownRows("nutrition", null)]).toEqual(["calories", "protein", "target"]);
    expect(big("applications")).toBe("total");
    expect(big("callbacks")).toBe("interviews");
    for (const j of ["personal", "journal", "content", customJournalCard("j1")]) {
      expect([big(j), ...defaultsOf(j)], j).toEqual(["count", "week", "last"]);
    }
  });

  it("every card but Seasons names one big number, which stays off under it on its own card", () => {
    for (const c of HOME_CARDS) {
      const heads = (c.rows as readonly { headline?: true; on: boolean }[]).filter((r) => r.headline);
      expect(heads.length, c.key).toBe(c.key === "longterm" ? 0 : 1);
      for (const h of heads) expect(h.on, c.key).toBe(false);
    }
  });
});

describe("a card's picked order", () => {
  const rows = [
    { key: "latest", label: "Latest", value: 180, unit: "lb" },
    { key: "thisWeek", label: "This wk", value: 181 },
    { key: "lastWeek", label: "Last wk", value: 182 },
  ];

  it("is kept on a single card; untouched cards keep the order given", () => {
    expect(pickRows("weight", { weight: ["lastWeek", "latest"] }, rows)).toEqual([
      { label: "Last wk", value: 182 },
      { label: "Latest", value: "180 lb" },
    ]);
    expect(pickRows("weight", null, rows).map((r) => r.label)).toEqual(["This wk", "Last wk"]);
  });

  it("keeps rows that share a key together (each application status)", () => {
    const st = [{ key: "total", label: "Applications", value: 9 }, ...["Applied", "OA"].map((label) => ({ key: "statuses", label, value: 1 }))];
    expect(pickRows("applications", { applications: ["statuses", "total"] }, st).map((r) => r.label)).toEqual(["Applied", "OA", "Applications"]);
  });
});

describe("a group's card", () => {
  const health = ["weight", "lifts", "nutrition"];

  it("inherits its members' big numbers first, never a tracker count, up to four stats", () => {
    expect(refs(defaultGroupStats(health))).toEqual(["weight.latest", "lifts.week", "nutrition.calories", "weight.thisWeek"]);
    const { stats, customized } = groupStats(health, {}, defaultsOf);
    expect(refs(stats)).toEqual(refs(defaultGroupStats(health)));
    expect(customized).toBe(false);
    expect(refs(defaultGroupStats(["weight", "nutrition"]))).toEqual(["weight.latest", "nutrition.calories", "weight.thisWeek", "nutrition.protein"]);
    expect(defaultGroupStats(["weight", "lifts", "nutrition", "runs", "chess"])).toHaveLength(4);
    expect(refs(defaultGroupStats(["applications", "callbacks"]))).toEqual(["applications.total", "callbacks.interviews", "callbacks.oas"]);
  });

  it("falls back to each member's first row when none has stats (cards that only open a screen)", () => {
    expect(refs(groupStats(["resume-base", "resume-bank"], {}, () => ["about"]).stats)).toEqual(["resume-base.about", "resume-bank.about"]);
  });

  it("keeps a picked order across members, dropping members that left and unknown stats", () => {
    const rows = { stats: [{ card: "nutrition", key: "protein" }, { card: "runs", key: "miles" }, { card: "weight", key: "latest" }, { card: "weight", key: "nope" }] };
    expect(refs(groupStats(health, rows, defaultsOf).stats)).toEqual(["nutrition.protein", "weight.latest"]);
    // Nothing left of the picks: the defaults again.
    expect(groupStats(["runs"], { stats: [{ card: "weight", key: "latest" }] }, defaultsOf)).toMatchObject({ customized: false });
  });

  it("reads the older per-member shape as before: picks in card order, else the first shown row", () => {
    const old = { weight: ["lastWeek", "thisWeek"], lifts: [] };
    const { stats, customized } = groupStats(health, old, defaultsOf);
    // Before, rows were Weight's picks, nothing from Lifts and Food log's first row; the big
    // number, once a tracker count, is now the first member's.
    expect(refs(stats)).toEqual(["weight.latest", "weight.thisWeek", "weight.lastWeek", "nutrition.protein"]);
    expect(customized).toBe(true);
    // Picks only for cards no longer in the group: the defaults.
    expect(groupStats(["runs", "chess"], old, defaultsOf).customized).toBe(false);
  });

  it("reads tracker_groups.rows defensively, and keeps only members' parts in either shape", () => {
    expect(readGroupRows(null)).toEqual({});
    expect(readGroupRows([1])).toEqual({});
    expect(readGroupRows({ weight: ["thisWeek"], bad: [1] })).toEqual({ weight: ["thisWeek"] });
    expect(readGroupRows({ stats: [{ card: "weight", key: "latest" }, { card: 1 }, null] })).toEqual({ stats: [{ card: "weight", key: "latest" }] });
    expect(keepMemberRows({ stats: [{ card: "weight", key: "latest" }, { card: "runs", key: "miles" }] }, ["runs"])).toEqual({ stats: [{ card: "runs", key: "miles" }] });
    expect(keepMemberRows({ weight: ["thisWeek"], runs: ["count"] }, ["runs"])).toEqual({ runs: ["count"] });
  });

  it("on Home leads with a stat, not the number of trackers", () => {
    const src = readFileSync(new URL("../../app/tabs/page.tsx", import.meta.url), "utf8");
    const block = src.slice(src.indexOf("const groupCards"), src.indexOf("const notGrouped"));
    expect(block).toContain("groupStats(");
    expect(block).not.toMatch(/members\.length === 1 \? "tracker"/);
    expect(block).not.toMatch(/value=\{members\.length\}/);
  });
});
