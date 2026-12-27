// Home's cards and their lines can be renamed from edit mode. The names are saved beside the picks
// in home_cards.rows (under "names"), so they go through the same draft, Done and Cancel; an empty
// name puts the built-in text back, and only Home's cards show them.
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GroupCard } from "@/components/GroupCard";
import { StatCard } from "@/components/StatCard";
import { StatsPicker } from "@/components/StatsPicker";
import { cardNames } from "@/lib/cardNames";
import type { DashboardDraft } from "@/lib/dashboardDraft";
import { dashboardDraftChanges } from "@/lib/dashboardDraftChanges";
import { groupableCard } from "@/lib/groupableCards";
import { pickRows, shownRows, type CardConfig, type KeyedRow } from "@/lib/homeCards";
import { namedRows } from "@/lib/namedRows";
import { resetDraftCard } from "@/lib/resetDraftCard";
import { setDraftCardName } from "@/lib/setDraftCardName";
import { setDraftCardRows } from "@/lib/setDraftCardRows";
import { withCardName } from "@/lib/withCardName";
import { withCardPicks } from "@/lib/withCardPicks";

const draft = (homeCards: CardConfig | null): DashboardDraft => ({ order: [], groups: [], homeCards, archived: [] });

describe("the stored names", () => {
  it("sit beside the picks under one key, and read back", () => {
    const config = withCardName(withCardName({ nutrition: ["protein"] }, "nutrition", null, "Food"), "personal", "week", "Journals");
    expect(config).toEqual({
      nutrition: ["protein"],
      names: { nutrition: { title: "Food" }, personal: { rows: { week: "Journals" } } },
    });
    expect(cardNames(config)).toEqual({ nutrition: { title: "Food" }, personal: { rows: { week: "Journals" } } });
  });

  it("are trimmed and cut to fit the card", () => {
    const config = withCardName(withCardName({}, "weight", null, `  ${"W".repeat(60)}  `), "weight", "thisWeek", "  This week  ");
    expect(cardNames(config).weight).toEqual({ title: "W".repeat(40), rows: { thisWeek: "This week" } });
    expect(cardNames(withCardName({}, "weight", "lastWeek", "L".repeat(50))).weight?.rows?.lastWeek).toHaveLength(30);
  });

  it("go back to the built-in text when cleared, leaving nothing behind", () => {
    const named = withCardName(withCardName({ lifts: ["last"] }, "weight", null, "Body"), "weight", "lastWeek", "Prev");
    const titleCleared = withCardName(named, "weight", null, "   ");
    expect(cardNames(titleCleared)).toEqual({ weight: { rows: { lastWeek: "Prev" } } });
    expect(withCardName(titleCleared, "weight", "lastWeek", "")).toEqual({ lifts: ["last"] });
  });

  it("ignore a card or line Home doesn't know, and lines named by what they count", () => {
    const config: CardConfig = { lifts: ["last"] };
    expect(withCardName(config, "nope", null, "X")).toBe(config);
    expect(withCardName(config, "journal:abc", null, "X")).toBe(config);
    expect(withCardName(config, "weight", "nope", "X")).toBe(config);
    expect(withCardName(config, "applications", "statuses", "X")).toBe(config);
  });

  it("read malformed names as none, and are never taken for a card's picks", () => {
    expect(cardNames(null)).toEqual({});
    expect(cardNames({ names: ["weight"] })).toEqual({});
    expect(cardNames({ names: { weight: { title: 3, rows: { a: "", b: " B " } } } } as unknown as CardConfig)).toEqual({ weight: { rows: { b: "B" } } });
    const config = withCardName({}, "weight", null, "Body");
    expect([...shownRows("weight", config)]).toEqual(["thisWeek", "lastWeek"]);
  });

  it("survive a change to the picks", () => {
    const config = withCardName({}, "prep", null, "Prep");
    expect(cardNames(withCardPicks(config, "prep", ["week"])).prep).toEqual({ title: "Prep" });
    expect(cardNames(withCardPicks(config, "weight", null)).prep).toEqual({ title: "Prep" });
  });
});

describe("the edit's draft", () => {
  it("renames, and Done sends the names with the picks", () => {
    const start = draft({ lifts: ["last"] });
    const next = setDraftCardName(start, "nutrition", null, "Food");
    expect(cardNames(next.homeCards).nutrition?.title).toBe("Food");
    expect(dashboardDraftChanges(start, next)?.p_home_cards).toEqual(next.homeCards);
    expect(dashboardDraftChanges(start, setDraftCardName(next, "nutrition", null, ""))).toBeNull();
  });

  it("leaves picks it couldn't read alone", () => {
    const unread = draft(null);
    expect(setDraftCardName(unread, "nutrition", null, "Food")).toBe(unread);
    expect(resetDraftCard(unread, "nutrition")).toBe(unread);
  });

  it("puts a card's lines and names back on Back to defaults, and only that card's", () => {
    let d = draft({});
    d = setDraftCardRows(d, "weight", ["lastWeek"]);
    d = setDraftCardName(d, "weight", null, "Body");
    d = setDraftCardName(d, "weight", "lastWeek", "Prev");
    d = setDraftCardName(d, "lifts", null, "Gym");
    expect(resetDraftCard(d, "weight").homeCards).toEqual({ names: { lifts: { title: "Gym" } } });
  });
});

describe("on the card", () => {
  const rows: KeyedRow<ReactNode>[] = [
    { key: "week", label: "Entries this week", value: 3 },
    { key: "last", label: "Last entry", value: "Dec 26" },
  ];
  const statuses: KeyedRow<ReactNode>[] = [
    { key: "total", label: "Applications", value: 37 },
    { key: "statuses", label: "Applied", value: 30 },
    { key: "statuses", label: "Rejected", value: 7 },
  ];

  it("a renamed line shows its new label with the value it always had", () => {
    const config = withCardName({}, "personal", "week", "Journals");
    const html = renderToStaticMarkup(createElement(StatCard, {
      title: "Journals", value: 9,
      rows: pickRows("personal", config, namedRows("personal", rows, cardNames(config).personal)),
    }));
    expect(html).toContain(">Journals</");
    expect(html).not.toContain("Entries this week");
    expect(html).toContain(">3<");
    expect(html).toContain("Last entry");
  });

  it("a group card shows its members' renamed lines", () => {
    const config = withCardName({}, "personal", "last", "Latest");
    const names = cardNames(config);
    const html = renderToStaticMarkup(createElement(GroupCard, {
      group: { id: "g", memberIds: ["personal"], rows: { stats: [{ card: "personal", key: "week" }, { card: "personal", key: "last" }] } },
      data: { rowsOf: (id) => (id === "personal" ? namedRows(id, rows, names[id]) : []), titleOf: (id) => groupableCard(id)?.title, ownKeys: () => ["week"] },
      title: "Me", icon: null,
    }));
    expect(html).toContain("Latest");
    expect(html).not.toContain("Last entry");
  });

  it("lines named by what they count keep their own names", () => {
    const stored = { names: { applications: { rows: { statuses: "X" } } } } as unknown as CardConfig;
    expect(namedRows("applications", statuses, cardNames(stored).applications).map((r) => r.label)).toEqual(["Applications", "Applied", "Rejected"]);
  });
});

describe("the picker", () => {
  const options = [{ card: "weight", title: "Weight", stats: [{ key: "thisWeek", label: "This week's average" }, { key: "lastWeek", label: "Last week's average" }] }];
  const picker = (labels?: Parameters<typeof StatsPicker>[0]["labels"]) => renderToStaticMarkup(createElement(StatsPicker, {
    options, value: null, defaults: [{ card: "weight", key: "thisWeek" }, { card: "weight", key: "lastWeek" }], onChange: () => {}, labels,
  }));

  it("gives each shown line a name field, its built-in label as the placeholder", () => {
    const html = picker({ of: (s) => (s.key === "lastWeek" ? null : { name: "Now", placeholder: "This wk" }), onChange: () => {}, renamed: true });
    expect(html.match(/<input[^>]*type="text"[^>]*>/g)).toHaveLength(1);
    expect(html).toContain('value="Now"');
    expect(html).toContain('placeholder="This wk"');
    expect(html).toContain('maxLength="30"');
    expect(html).toContain("Back to defaults");
  });

  it("has no name fields without `labels`, as in Settings", () => {
    expect(picker()).not.toContain('type="text"');
    expect(picker()).not.toContain("Back to defaults");
  });
});
