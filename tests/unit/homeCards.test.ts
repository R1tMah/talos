// Home cards: which rows each TALOS card shows, from the owner's picks or the defaults.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cleanPick, HOME_CARDS, inheritLegacyPicks, pickRows, shownRows } from "@/lib/homeCards";
import { GROUPABLE_CARDS } from "@/lib/groupableCards";

// The Callbacks card: OAs and recruiter calls show by default. Saved meals' count doesn't.
const rows = [
  { key: "oas", label: "OAs", value: 1 },
  { key: "recruiter", label: "Recruiter", value: 2 },
];
const off = [{ key: "count", label: "Saved meals", value: 7 }];

describe("which rows a card shows", () => {
  it("an untouched card shows its defaults, in the order given", () => {
    expect(pickRows("callbacks", {}, rows).map((r) => r.label)).toEqual(["OAs", "Recruiter"]);
    expect(pickRows("callbacks", null, rows).map((r) => r.label)).toEqual(["OAs", "Recruiter"]);
    expect(pickRows("meals", {}, off)).toEqual([]);
  });

  it("a customized card shows exactly the picked rows, and keys don't reach StatCard", () => {
    expect(pickRows("callbacks", { callbacks: ["recruiter"] }, rows)).toEqual([{ label: "Recruiter", value: 2 }]);
    expect(pickRows("callbacks", { callbacks: [] }, rows)).toEqual([]);
    expect(pickRows("meals", { meals: ["count"] }, off)).toEqual([{ label: "Saved meals", value: 7 }]);
  });

  it("other cards' picks don't leak", () => {
    expect(pickRows("callbacks", { weight: ["lastWeek"] }, rows).map((r) => r.label)).toEqual(["OAs", "Recruiter"]);
  });

  it("a fallback row shows on an untouched card only", () => {
    const st = [{ key: "count", label: "Saved meals", value: 4, fallback: true }];
    expect(pickRows("meals", {}, st)).toHaveLength(1);
    expect(pickRows("meals", { meals: [] }, st)).toHaveLength(0);
    expect(pickRows("meals", { meals: ["count"] }, [{ ...st[0], fallback: false }])).toHaveLength(1);
  });

  it("several rows can share one key (each application status)", () => {
    const st = ["Applied", "OA", "Rejected"].map((label) => ({ key: "statuses", label, value: 1 }));
    expect(pickRows("applications", { applications: ["statuses"] }, st)).toHaveLength(3);
    expect(pickRows("applications", {}, st)).toHaveLength(3);
  });
});

describe("what gets saved", () => {
  it("only known rows, once each, in the order picked", () => {
    expect(cleanPick("callbacks", ["recruiter", "nope", "oas", "oas"])).toEqual(["recruiter", "oas"]);
    expect(cleanPick("not-a-card", ["x"])).toEqual([]);
  });

  it("defaults are what each card shows", () => {
    expect([...shownRows("callbacks", {})]).toEqual(["interviewsMonth", "oas", "recruiter"]);
    expect([...shownRows("weight", {})]).toEqual(["thisWeek", "lastWeek"]);
    expect(shownRows("meals", {}).has("count")).toBe(false);
  });
});

describe("picks made on the old Recruiting card", () => {
  it("carry to Applications and Callbacks, and never override a pick made since", () => {
    expect(inheritLegacyPicks({ recruiting: ["interviews", "oas", "statuses"] })).toMatchObject({ applications: ["statuses"], callbacks: ["oas"] });
    expect(inheritLegacyPicks({ recruiting: ["recruiter"] })).toMatchObject({ applications: [], callbacks: ["recruiter"] });
    expect(inheritLegacyPicks({ recruiting: ["statuses"], callbacks: ["oas"] })).toMatchObject({ applications: ["statuses"], callbacks: ["oas"] });
  });

  it("an untouched account stays untouched", () => {
    expect(inheritLegacyPicks({ weight: ["thisWeek"] })).toEqual({ weight: ["thisWeek"] });
    expect(inheritLegacyPicks({})).toEqual({});
    expect(inheritLegacyPicks(null)).toBeNull();
  });
});

describe("the registry matches the rows Home builds", () => {
  it("card and row keys are unique", () => {
    const cards = HOME_CARDS.map((c) => c.key);
    expect(new Set(cards).size).toBe(cards.length);
    for (const c of HOME_CARDS) expect(new Set(c.rows.map((r) => r.key)).size).toBe(c.rows.length);
  });

  it("every card has rows built on the page, with keys its entry names", () => {
    const src = readFileSync(new URL("../../lib/useCardRows.ts", import.meta.url), "utf8");
    for (const def of HOME_CARDS) {
      // The rows sit in a `const <card>Rows` in lib/useCardRows.ts (a hyphen becomes camelCase); Seasons' are inline.
      const name = def.key.replace(/-(\w)/g, (_, c: string) => c.toUpperCase());
      const start = src.indexOf(`const ${name}Rows`);
      // Seasons' rows are inline; the recruiting cards' come from lib/recruitingCardRows.ts (tested in recruitingMetrics.test.ts).
      expect(start >= 0 || ["longterm", "applications", "callbacks", "prep"].includes(def.key), def.key).toBe(true);
      if (start < 0) continue;
      const body = src.slice(start, src.indexOf("\n  const ", start + 1));
      for (const [, key] of body.matchAll(/key: "([A-Za-z]+)"/g)) expect(def.rows.some((r) => r.key === key), `${def.key}.${key}`).toBe(true);
    }
  });

  it("every card on Home has its rows in rowsByCard, and every card with picks is a card", () => {
    const src = readFileSync(new URL("../../lib/useCardRows.ts", import.meta.url), "utf8");
    const byCard = src.slice(src.indexOf("const rowsByCard"), src.indexOf("for (const j of customJournals)"));
    for (const c of GROUPABLE_CARDS) expect(byCard, c.id).toContain(c.id.includes("-") ? `"${c.id}":` : `${c.id}:`);
    const ids = new Set<string>(GROUPABLE_CARDS.map((c) => c.id));
    for (const def of HOME_CARDS) expect(ids.has(def.key) || def.key === "longterm", def.key).toBe(true);
  });
});

it("passes both default sections to the dashboard, with groups' cards joining the daily one", () => {
  const src = readFileSync(new URL("../../lib/useDashboardCards.tsx", import.meta.url), "utf8");
  const layout = src.slice(src.indexOf("layout: {"));
  // Grouped cards are taken out of the lists, and each group's own card joins the daily one.
  expect(layout).toContain("dailyCards.filter(notGrouped)");
  expect(layout).toContain("occasionalCards.filter(notGrouped)");
  expect(layout).toContain("...groupCards");
});
