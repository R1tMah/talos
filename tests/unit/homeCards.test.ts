// Home cards: which rows each TALOS card shows, from the owner's picks or the defaults.

import { readFileSync } from "node:fs";
import { ONCE_IN_A_WHILE } from "@/lib/tabs";
import { describe, expect, it } from "vitest";
import { cardDef, cleanPick, HOME_CARDS, pickRows, shownRows } from "@/lib/homeCards";

// The Recruiting card: Interviews and OAs show by default, Applications by status doesn't.
const rows = [
  { key: "interviews", label: "Interviews", value: 3 },
  { key: "statuses", label: "Applied", value: 2 },
  { key: "oas", label: "OAs", value: 1 },
];

describe("which rows a card shows", () => {
  it("an untouched card shows its defaults, in the order given", () => {
    expect(pickRows("recruiting", {}, rows).map((r) => r.label)).toEqual(["Interviews", "OAs"]);
    expect(pickRows("recruiting", null, rows).map((r) => r.label)).toEqual(["Interviews", "OAs"]);
  });

  it("a customized card shows exactly the picked rows, and keys don't reach StatCard", () => {
    expect(pickRows("recruiting", { recruiting: ["statuses"] }, rows)).toEqual([{ label: "Applied", value: 2 }]);
    expect(pickRows("recruiting", { recruiting: [] }, rows)).toEqual([]);
  });

  it("other cards' picks don't leak", () => {
    expect(pickRows("recruiting", { weight: ["lastWeek"] }, rows).map((r) => r.label)).toEqual(["Interviews", "OAs"]);
  });

  it("a fallback row shows on an untouched card only", () => {
    const st = [{ key: "statuses", label: "Applied", value: 4, fallback: true }];
    expect(pickRows("recruiting", {}, st)).toHaveLength(1);
    expect(pickRows("recruiting", { recruiting: ["oas"] }, st)).toHaveLength(0);
    expect(pickRows("recruiting", { recruiting: ["statuses"] }, [{ ...st[0], fallback: false }])).toHaveLength(1);
  });

  it("several rows can share one key (each application status)", () => {
    const st = ["Applied", "OA", "Rejected"].map((label) => ({ key: "statuses", label, value: 1 }));
    expect(pickRows("recruiting", { recruiting: ["statuses"] }, st)).toHaveLength(3);
  });
});

describe("what gets saved", () => {
  it("only known rows, once each, in the card's own order", () => {
    expect(cleanPick("recruiting", ["oas", "nope", "interviews", "interviews"])).toEqual(["interviews", "oas"]);
    expect(cleanPick("not-a-card", ["x"])).toEqual([]);
  });

  it("defaults are what each card showed before", () => {
    expect([...shownRows("recruiting", {})]).toEqual(["interviews", "oas", "recruiter"]);
    expect([...shownRows("weight", {})]).toEqual(["thisWeek", "lastWeek", "lifts"]);
    expect(shownRows("recruiting", {}).has("statuses")).toBe(false);
  });
});

describe("the registry matches the home page", () => {
  it("card and row keys are unique", () => {
    const cards = HOME_CARDS.map((c) => c.key);
    expect(new Set(cards).size).toBe(cards.length);
    for (const c of HOME_CARDS) expect(new Set(c.rows.map((r) => r.key)).size).toBe(c.rows.length);
  });

  it("every card and literal row key the page uses exists", () => {
    const src = readFileSync(new URL("../../app/tabs/page.tsx", import.meta.url), "utf8");
    const calls = [...src.matchAll(/pickRows\("([a-z]+)", cards, ([\s\S]*?)\)\}/g)];
    expect(calls.length).toBeGreaterThanOrEqual(11);
    for (const [, card, call] of calls) {
      const def = cardDef(card);
      expect(def, card).toBeDefined();
      // The rows sit in a `const <card>Rows` above the cards; Seasons' are inline.
      const start = src.indexOf(`const ${card}Rows`);
      const body = start < 0 ? call : src.slice(start, src.indexOf("\n  const ", start + 1));
      expect(start >= 0 || card === "longterm", card).toBe(true);
      for (const [, key] of body.matchAll(/key: "([A-Za-z]+)"/g)) expect(def!.rows.some((r) => r.key === key), `${card}.${key}`).toBe(true);
    }
  });
});

it("passes both default sections to the dashboard for every account with distinct card IDs", () => {
  const src = readFileSync(new URL("../../app/tabs/page.tsx", import.meta.url), "utf8");
  const layout = src.match(/<DashboardLayout[\s\S]*?\/>/)?.[0];
  // Grouped cards are taken out of the lists, and each group's own card joins the daily one.
  expect(layout).toContain("dailyCards.filter(notGrouped)");
  expect(layout).toContain("occasionalCards.filter(notGrouped)");
  const ids = [...src.matchAll(/<StatCard\s+key="([^"]+)"/g)].map((match) => match[1]);
  ids.push(...ONCE_IN_A_WHILE.map((site) => site.key));
  expect(ids).toEqual(expect.arrayContaining(["recruiting", "journals", "letters"]));
  expect(new Set(ids).size).toBe(ids.length);
});
