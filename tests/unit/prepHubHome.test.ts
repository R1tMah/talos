// Preparation is the hub (owner decision 2026-12-27): LeetCode, System Design, AI-Assisted and
// Behavioral stop being Home cards. Saved orders, groups and picks still name them, so every read
// gives one Preparation card in their place, carrying the numbers they showed.
import { describe, expect, it } from "vitest";
import { cardAvailable } from "@/lib/cardAvailable";
import { groupableCard } from "@/lib/groupableCards";
import { groupStats } from "@/lib/groupStats";
import { cardDef, inheritLegacyPicks, pickKeyedRows, shownRows } from "@/lib/homeCards";
import { mergeCardIds } from "@/lib/mergeCardIds";
import { mergeGroupCards } from "@/lib/mergeGroupCards";
import { PREP_PICKS_MERGED } from "@/lib/prep/PREP_PICKS_MERGED";
import { prepToolHead } from "@/lib/prep/prepToolHead";
import { cardRowsOffered } from "@/lib/prep/cardRowsOffered";
import type { TrackerGroup } from "@/lib/trackerGroup";
import { withCardPicks } from "@/lib/withCardPicks";

const TOOLS = ["leetcode", "sysdesign", "aiassisted", "behavioral"];
const group = (id: string, memberIds: string[], rows: TrackerGroup["rows"] = {}): TrackerGroup => ({ id, name: id, icon: "briefcase", memberIds, rows });
const refs = (stats: { card: string; key: string }[]) => stats.map((s) => `${s.card}.${s.key}`);

describe("the four cards are gone", () => {
  it("no tool is a card any more, for anyone; Preparation is everyone's", () => {
    for (const t of TOOLS) {
      expect(groupableCard(t), t).toBeUndefined();
      expect(cardAvailable(t, true, null), t).toBe(false);
    }
    expect(cardAvailable("prep", false, null)).toBe(true);
  });
});

describe("a saved order", () => {
  it("the old LeetCode card becomes Preparation, in its place", () => {
    expect(mergeCardIds(["weight", "leetcode", "runs"])).toEqual(["weight", "prep", "runs"]);
  });

  it("several old cards and Preparation itself make one Preparation, at the first of them", () => {
    expect(mergeCardIds(["leetcode", "weight", "prep", "sysdesign", "behavioral"])).toEqual(["prep", "weight"]);
    expect(mergeCardIds(["prep", "aiassisted"])).toEqual(["prep"]);
    expect(mergeCardIds(["@swap/sysdesign", "@swap/prep"])).toEqual(["@swap/prep"]);
  });
});

describe("a saved group", () => {
  it("keeps its membership: old cards become one Preparation, where the first was", () => {
    const [out] = mergeGroupCards([group("g", ["applications", "leetcode", "callbacks", "sysdesign"])]);
    expect(out.memberIds).toEqual(["applications", "prep", "callbacks"]);
  });

  it("with Preparation already in it, isn't given a second", () => {
    const [out] = mergeGroupCards([group("g", ["prep", "leetcode", "aiassisted"])]);
    expect(out.memberIds).toEqual(["prep"]);
  });

  it("old cards in two groups: Preparation stays in the oldest only", () => {
    const [a, b] = mergeGroupCards([group("a", ["weight", "leetcode"]), group("b", ["sysdesign", "runs"])]);
    expect(a.memberIds).toEqual(["weight", "prep"]);
    expect(b.memberIds).toEqual(["runs"]);
  });

  it("saved stats move to the same numbers on Preparation, in order", () => {
    const [out] = mergeGroupCards([group("g", ["applications", "leetcode", "behavioral"], {
      stats: [{ card: "leetcode", key: "week" }, { card: "applications", key: "total" }, { card: "behavioral", key: "score" }, { card: "leetcode", key: "redo" }],
    })]);
    expect(out.rows).toEqual({ stats: [
      { card: "prep", key: "leetcode.week" }, { card: "applications", key: "total" }, { card: "prep", key: "behavioral.score" }, { card: "prep", key: "leetcode.redo" },
    ] });
    expect(refs(groupStats(out.memberIds, out.rows, () => []).stats)).toEqual(["prep.leetcode.week", "applications.total", "prep.behavioral.score", "prep.leetcode.redo"]);
  });

  it("an untouched group keeps showing what it showed: the old cards' defaults, moved to Preparation", () => {
    const [out] = mergeGroupCards([group("g", ["applications", "leetcode", "callbacks"])]);
    expect(out.memberIds).toEqual(["applications", "prep", "callbacks"]);
    expect(refs(groupStats(out.memberIds, out.rows, () => []).stats))
      .toEqual(["applications.total", "prep.leetcode.week", "callbacks.interviews", "prep.leetcode.days"]);
  });

  it("an untouched group without the old cards stays untouched", () => {
    const g = group("g", ["applications", "callbacks"]);
    expect(mergeGroupCards([g])[0]).toBe(g);
  });

  it("the older per-member picks move too", () => {
    const [out] = mergeGroupCards([group("g", ["leetcode", "applications"], { leetcode: ["days"], applications: ["total"] })]);
    expect(out.memberIds).toEqual(["prep", "applications"]);
    expect(out.rows).toEqual({ prep: ["leetcode.days"], applications: ["total"] });
  });
});

describe("Preparation's own card picks", () => {
  it("offers every old card's rows, and shows four by default: prep time, LeetCode this week and redo, mocks this week", () => {
    const def = cardDef("prep")!;
    expect(def.rows.filter((r) => r.on).map((r) => r.key)).toEqual(["minutesWeek", "leetcode.week", "leetcode.redo", "mocks.week"]);
    expect(def.rows.filter((r) => r.headline).map((r) => r.key)).toEqual(["week"]);
    for (const k of ["month", "leetcode.days", "sysdesign.mocks", "sysdesign.last", "aiassisted.mocks", "behavioral.score", "behavioral.last"]) {
      expect(def.rows.some((r) => r.key === k), k).toBe(true);
    }
  });

  it("an untouched account is left untouched: the four defaults apply", () => {
    expect(inheritLegacyPicks({})).toEqual({});
    expect(inheritLegacyPicks({ weight: ["latest"] })).toEqual({ weight: ["latest"] });
  });

  it("every old card folded in still gives the same four rows: the old cards' picks don't widen it", () => {
    const owner = { leetcode: ["days", "redo"], sysdesign: ["last"], aiassisted: [], behavioral: ["mocks", "last"] };
    const out = inheritLegacyPicks(owner);
    expect(out).toEqual(owner);
    expect([...shownRows("prep", out)]).toEqual(["minutesWeek", "leetcode.week", "leetcode.redo", "mocks.week"]);
  });

  it("a user who picked Preparation's rows keeps them, with the sections' defaults after", () => {
    expect(inheritLegacyPicks({ prep: ["week", "month"], leetcode: ["days"] })!.prep).toEqual(["week", "month", "leetcode.week", "leetcode.redo", "mocks.week"]);
    expect(inheritLegacyPicks({ prep: [] })!.prep).toEqual(["leetcode.week", "leetcode.redo", "mocks.week"]);
  });

  it("once Preparation is saved, its picks are used exactly, old ones dropped", () => {
    const saved = withCardPicks({ leetcode: ["redo"], weight: ["latest"] }, "prep", ["week", "leetcode.days", "nope"]);
    expect(saved).toEqual({ weight: ["latest"], prep: ["week", "leetcode.days"], [PREP_PICKS_MERGED]: [] });
    expect(inheritLegacyPicks(saved)).toEqual(saved);
    // Every tool row removed on purpose stays removed.
    const none = withCardPicks({}, "prep", ["week"]);
    expect([...shownRows("prep", inheritLegacyPicks(none))]).toEqual(["week"]);
    // Back to defaults: the old picks go too, and the four defaults apply.
    const reset = withCardPicks({ leetcode: ["redo"], prep: ["week"] }, "prep", null);
    expect(reset).toEqual({ [PREP_PICKS_MERGED]: [] });
    expect([...shownRows("prep", inheritLegacyPicks(reset))]).toEqual(["minutesWeek", "leetcode.week", "leetcode.redo", "mocks.week"]);
  });

  it("another card's save leaves the old picks to carry over", () => {
    expect(withCardPicks({ leetcode: ["redo"] }, "weight", ["latest"])).toEqual({ leetcode: ["redo"], weight: ["latest"] });
  });

  it("a section's rows show only while its tool is on: the live rows decide", () => {
    const live = [{ key: "minutesWeek", label: "Prep time this wk", value: 1 }, { key: "leetcode.week", label: "LeetCode this wk", value: 3 }];
    expect(pickKeyedRows("prep", null, live).map((r) => r.key)).toEqual(["minutesWeek", "leetcode.week"]);
  });

  it("its picker offers only the sections that are on, Behavioral only to the owner", () => {
    const keys = (archived: Set<string> | null, owner: boolean) => cardRowsOffered("prep", archived, owner).map((r) => r.key);
    expect(keys(new Set(["sysdesign", "aiassisted"]), false).filter((k) => k.includes("."))).toEqual(["leetcode.week", "leetcode.days", "leetcode.redo"]);
    // The combined mocks line needs a mock tracker on.
    expect(keys(new Set(["leetcode", "aiassisted"]), false)).toContain("mocks.week");
    expect(keys(new Set(), false).some((k) => k.startsWith("behavioral."))).toBe(false);
    expect(keys(new Set(), true).some((k) => k.startsWith("behavioral."))).toBe(true);
    expect(cardRowsOffered("weight", new Set(), false)).toEqual(cardDef("weight")!.rows);
  });
});

describe("Preparation's big number with its own log hidden", () => {
  it("is its first shown section's old big number", () => {
    expect(prepToolHead([{ key: "leetcode.days", label: "", value: 2 }, { key: "leetcode.week", label: "", value: 5 }])).toEqual({ value: 5, unit: "problems this wk" });
    expect(prepToolHead([{ key: "sysdesign.mocks", label: "", value: 1 }])).toEqual({ value: 1, unit: "system design mock" });
    expect(prepToolHead([{ key: "behavioral.score", label: "", value: "–" }])).toEqual({ value: "–", unit: undefined });
    expect(prepToolHead([{ key: "minutesWeek", label: "", value: 3 }])).toBeNull();
  });
});
