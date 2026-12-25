// Onboarding's example numbers (2G-02): one for every card row, shown only on an empty card, and labeled.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GroupCard } from "@/components/GroupCard";
import { StatCard } from "@/components/StatCard";
import { cardExamples } from "@/lib/examples/cardExamples";
import { exampleOf } from "@/lib/examples/exampleOf";
import { ExamplesContext } from "@/lib/examples/ExamplesContext";
import { useCardExamples } from "@/lib/examples/useCardExamples";
import type { GroupCardData } from "@/lib/GroupCardData";
import { HOME_CARDS, pickRows, type KeyedRow } from "@/lib/homeCards";
import type { HomeStats } from "@/lib/homeStats";
import { countRecruiting } from "@/lib/recruiting/metrics/countRecruiting";
import type { useCardRows } from "@/lib/useCardRows";

type Reads = ReturnType<typeof useCardRows>;
const TODAY = "2026-12-17";

const emptyStats: HomeStats = {
  weight: { latest: null, thisWeek: null, lastWeek: null },
  nutrition: { cal: 0, p: 0, calTarget: 2000, pTarget: 150, meals: 0, foods: 0 },
  leetcode: { week: 0, days: 0, redo: 0, total: 0 },
  applications: { total: 0, byStatus: {} },
  recruiting: countRecruiting({ today: TODAY, opportunities: [], events: [], prepEntries: [] }),
  notes: Object.fromEntries(["personal", "content", "journal", "talos", "sysdesign", "aiassisted"].map((k) => [k, { n: 0, week: 0, last: null }])) as HomeStats["notes"],
  customNotes: {},
  lifts: { week: 0, last: null },
  runs: { week: 0, miles: 0, last: null },
};
const none = { rows: [], failed: false };
const reads = (over: Partial<Reads> = {}): Reads => ({
  stats: emptyStats, failed: false, liftoff: { data: { week: 0, last: null }, failed: false }, letters: { sealed: 0, next: null, opened: 0, lastOpened: null },
  lettersRead: { sealed: 0, next: null, opened: 0, lastOpened: null }, learning: none, longTerm: none, recs: none, mocks: none,
  chess: { data: null, failed: false }, ...over,
} as unknown as Reads);

describe("the example table", () => {
  it("has an example for every row of every card but Seasons", () => {
    const table = cardExamples(TODAY) as Record<string, { rows: Record<string, unknown> }>;
    for (const card of HOME_CARDS) {
      if (card.key === "longterm") continue;
      expect(table[card.key], card.key).toBeDefined();
      for (const row of card.rows) expect(table[card.key].rows[row.key], `${card.key}.${row.key}`).toBeDefined();
      expect(Object.keys(table[card.key].rows).sort(), card.key).toEqual(card.rows.map((r) => r.key).sort());
    }
  });

  it("dates its last rows in the past and its next rows in the future", () => {
    const t = cardExamples(TODAY);
    expect((t.lifts.rows.last as { value: string }).value).toBe("Dec 16");
    expect((t.letters.rows.next as { value: string }).value).toBe("Jan 26");
  });
});

describe("which cards show an example", () => {
  it("an empty card shows its example, every row flagged", () => {
    const ex = exampleOf("weight", reads(), TODAY)!;
    expect(ex.value).toBe(172.4);
    expect(ex.rows.map((r) => r.key)).toEqual(["latest", "thisWeek", "lastWeek"]);
    expect(ex.rows.every((r) => r.example)).toBe(true);
  });

  it("a card with data of the user's own shows none", () => {
    const stats = { ...emptyStats, weight: { latest: 180, thisWeek: null, lastWeek: null } };
    expect(exampleOf("weight", reads({ stats }), TODAY)).toBeNull();
    expect(exampleOf("nutrition", reads({ stats: { ...emptyStats, nutrition: { ...emptyStats.nutrition, foods: 3 } } }), TODAY)).toBeNull();
    expect(exampleOf("lifts", reads({ liftoff: { data: { week: 0, last: { workout: "Push", date: "2026-12-01" } }, failed: false } as Reads["liftoff"] }), TODAY)).toBeNull();
    expect(exampleOf("experiences", reads({ recs: { rows: [{}], failed: false } as unknown as Reads["recs"] }), TODAY)).toBeNull();
  });

  it("recruiting cards: an example only while nothing is logged, and none for Preparation without its log", () => {
    const rec = emptyStats.recruiting!;
    expect(exampleOf("applications", reads(), TODAY)?.rows.map((r) => r.key)).toContain("appliedWeek");
    expect(exampleOf("callbacks", reads(), TODAY)?.value).toBe(1);
    expect(exampleOf("prep", reads(), TODAY)?.value).toBe(4);
    // A saved job alone is the user's own: Applications shows it, not an example.
    expect(exampleOf("applications", reads({ stats: { ...emptyStats, recruiting: { ...rec, active: { ...rec.active, total: 1 } } } }), TODAY)).toBeNull();
    expect(exampleOf("callbacks", reads({ stats: { ...emptyStats, recruiting: { ...rec, eventsLogged: 1 } } }), TODAY)).toBeNull();
    expect(exampleOf("prep", reads({ stats: { ...emptyStats, recruiting: { ...rec, prep: null } } }), TODAY)).toBeNull();
  });

  it("none while loading, or when a read failed (it says Failed instead)", () => {
    expect(exampleOf("weight", reads({ stats: null }), TODAY)).toBeNull();
    expect(exampleOf("weight", reads({ stats: null, failed: true }), TODAY)).toBeNull();
    // Only the recruiting read failed: its cards say Failed, the rest still get examples.
    const recruitingFailed = reads({ stats: { ...emptyStats, applications: null, recruiting: null } });
    for (const card of ["applications", "callbacks", "prep"]) expect(exampleOf(card, recruitingFailed, TODAY)).toBeNull();
    expect(exampleOf("weight", recruitingFailed, TODAY)).not.toBeNull();
    expect(exampleOf("learning", reads({ learning: { rows: null, failed: false } as unknown as Reads["learning"] }), TODAY)).toBeNull();
  });

  it("a custom journal borrows a journal's example; a card that only opens a screen has none", () => {
    expect(exampleOf("journal:abc", reads(), TODAY)?.rows.map((r) => r.key)).toEqual(["count", "week", "last"]);
    expect(exampleOf("journal:abc", reads({ stats: { ...emptyStats, customNotes: { abc: { n: 1, week: 1, last: TODAY } } } }), TODAY)).toBeNull();
    expect(exampleOf("resume-base", reads(), TODAY)).toBeNull();
  });

  it("uses the journal's own labels on example rows", () => {
    const rowsByCard = {
      personal: [{ key: "count", label: "Personal entries", value: 0 }],
      "journal:abc": [{ key: "count", label: "Travel entries", value: 0 }],
    };
    const data = reads({ rowsByCard });
    expect(exampleOf("personal", data, TODAY)?.rows[0]).toMatchObject({ label: "Personal entries", value: 12 });
    expect(exampleOf("journal:abc", data, TODAY)?.rows[0]).toMatchObject({ label: "Travel entries", value: 12 });
  });

  it("follows the stat picker: the same keys pick the same rows", () => {
    const rows = exampleOf("weight", reads(), TODAY)!.rows;
    expect(pickRows("weight", { weight: ["lastWeek", "latest"] }, rows)).toEqual([
      { label: "Last wk", value: "173.6" },
      { label: "Latest", value: "172.4 lb" },
    ]);
  });
});

describe("examples are labeled", () => {
  it("a card with example numbers is tagged, muted and says so to screen readers", () => {
    const html = renderToStaticMarkup(createElement(StatCard, { title: "Weight", href: "/tabs/weight", value: 172.4, unit: "lb", example: true }));
    expect(html).toContain('class="card stat example"');
    expect(html).toContain("Example");
    expect(html).toContain('<span class="visually-hidden">: made-up numbers, not your data</span>');
  });

  it("a card with real numbers isn't", () => {
    const html = renderToStaticMarkup(createElement(StatCard, { title: "Weight", href: "/tabs/weight", value: 180, unit: "lb" }));
    expect(html).not.toContain("Example");
    expect(html).not.toContain("example");
  });

  it("a group built from an example card shows the example's stats, labeled; a real member's rows aren't muted", () => {
    const ex = exampleOf("weight", reads(), TODAY)!.rows;
    const real: KeyedRow<string | number>[] = [{ key: "week", label: "This wk", value: 2, unit: "workouts" }, { key: "last", label: "Last", value: "Dec 1" }];
    const data: GroupCardData = { rowsOf: (c) => (c === "weight" ? ex : real), titleOf: (c) => ({ weight: "Weight", lifts: "Lifts" })[c], ownKeys: () => [] };
    const html = renderToStaticMarkup(createElement(GroupCard, { group: { id: "g", memberIds: ["weight", "lifts"], rows: {} }, data, title: "Fitness", icon: null }));
    expect(html).toContain('class="card stat example"');
    expect(html).toContain("172.4");
    expect(html).toMatch(/class="stat-row num"><span>Last<\/span>/);

    const realFirst = renderToStaticMarkup(createElement(GroupCard, { group: { id: "g", memberIds: ["lifts", "weight"], rows: {} }, data, title: "Fitness", icon: null }));
    expect(realFirst).toContain('class="card stat"');
    expect(realFirst).toContain("Example");
    expect(realFirst).toMatch(/class="stat-row num example"><span>This wk/);
  });
});

describe("only inside onboarding's provider", () => {
  const Probe = () => String(useCardExamples(reads())?.("weight")?.value ?? "none");
  it("off by default, as on Home", () => {
    expect(renderToStaticMarkup(createElement(Probe))).toBe("none");
  });
  it("on inside ExamplesContext", () => {
    expect(renderToStaticMarkup(createElement(ExamplesContext.Provider, { value: true }, createElement(Probe)))).toBe("172.4");
  });
});
