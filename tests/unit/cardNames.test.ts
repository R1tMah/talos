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

  it("ignore a card or line Home doesn't know, and a pill line renamed as a whole", () => {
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

  it("a pill line renamed as a whole (never stored now) leaves each pill its own name", () => {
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

describe("units, status pills and journal lines", () => {
  it("store a unit beside the title, trimmed and cut to fit, and clear back to the built-in one", () => {
    const config = withCardName({ weight: ["thisWeek"] }, "callbacks", { unit: true }, `  ${"u".repeat(40)}  `);
    expect(cardNames(config).callbacks).toEqual({ unit: "u".repeat(24) });
    const titled = withCardName(config, "callbacks", null, "Calls");
    expect(cardNames(withCardName(titled, "callbacks", { unit: true }, " "))).toEqual({ callbacks: { title: "Calls" } });
    expect(withCardName(config, "callbacks", { unit: true }, "")).toEqual({ weight: ["thisWeek"] });
  });

  it("name each status or stage pill by what it counts, and only those lines", () => {
    let config = withCardName({}, "applications", { row: "statuses", of: "Applied" }, "Sent");
    config = withCardName(config, "applications", { row: "stages", of: "interview" }, "Talking");
    config = withCardName(config, "applications", { row: "statuses", of: "Rejected" }, "No");
    expect(cardNames(config).applications).toEqual({
      values: { statuses: { Applied: "Sent", Rejected: "No" }, stages: { interview: "Talking" } },
    });
    expect(withCardName(config, "applications", { row: "total", of: "x" }, "Y")).toBe(config);
    expect(withCardName(config, "applications", { row: "statuses", of: "" }, "Y")).toBe(config);
    const cleared = withCardName(withCardName(config, "applications", { row: "stages", of: "interview" }, ""), "applications", { row: "statuses", of: "Rejected" }, "");
    expect(cardNames(cleared).applications).toEqual({ values: { statuses: { Applied: "Sent" } } });
  });

  it("let a custom journal's unit and lines be renamed, never its title, and a group only its unit", () => {
    const config = withCardName(withCardName({}, "journal:abc", { unit: true }, "notes"), "journal:abc", "week", "This week");
    expect(cardNames(config)["journal:abc"]).toEqual({ unit: "notes", rows: { week: "This week" } });
    expect(withCardName(config, "journal:abc", null, "X")).toBe(config);
    expect(withCardName(config, "journal:abc", "nope", "X")).toBe(config);
    const grouped = withCardName(config, "group:g1", { unit: true }, "calls");
    expect(cardNames(grouped)["group:g1"]).toEqual({ unit: "calls" });
    expect(withCardName(grouped, "group:g1", null, "X")).toBe(grouped);
    expect(withCardName(grouped, "group:g1", "week", "X")).toBe(grouped);
  });

  it("read a malformed unit or pill map as none", () => {
    const stored = { names: { applications: { unit: 4, values: { statuses: "x", stages: { saved: " Kept ", applied: 2 }, offers: [] } } } } as unknown as CardConfig;
    expect(cardNames(stored)).toEqual({ applications: { values: { stages: { saved: "Kept" } } } });
    expect(cardNames({ names: { weight: { unit: "  " } } } as unknown as CardConfig)).toEqual({});
  });

  it("go away with Back to defaults, unit and pills too", () => {
    let d = draft({});
    d = setDraftCardName(d, "applications", { unit: true }, "sent");
    d = setDraftCardName(d, "applications", { row: "statuses", of: "Applied" }, "Out");
    d = setDraftCardName(d, "callbacks", { unit: true }, "calls");
    expect(resetDraftCard(d, "applications").homeCards).toEqual({ names: { callbacks: { unit: "calls" } } });
  });

  it("put a pill's new name on the card, matched by what it counts, not by its place", () => {
    const pills: KeyedRow<ReactNode>[] = [
      { key: "statuses", label: "Applied", of: "Applied", value: 30 },
      { key: "statuses", label: "Rejected", of: "Rejected", value: 7 },
      { key: "stages", label: "Active, interview", of: "interview", value: 2 },
    ];
    const config = withCardName(withCardName({}, "applications", { row: "statuses", of: "Rejected" }, "No"), "applications", { row: "stages", of: "interview" }, "Talking");
    expect(namedRows("applications", pills, cardNames(config).applications).map((r) => r.label)).toEqual(["Applied", "No", "Talking"]);
  });

  it("shows a renamed unit and status pill on a rendered card", () => {
    const pills: KeyedRow<ReactNode>[] = [
      { key: "total", label: "Applied, all time", value: 37 },
      { key: "statuses", label: "Applied", of: "Applied", value: 30 },
      { key: "statuses", label: "Rejected", of: "Rejected", value: 7 },
    ];
    const config = withCardName(withCardName({}, "applications", { unit: true }, "sent out"), "applications", { row: "statuses", of: "Applied" }, "Waiting");
    const name = cardNames(config).applications;
    const html = renderToStaticMarkup(createElement(StatCard, {
      title: "Applications", value: 37, unit: name?.unit ?? "applied",
      rows: pickRows("applications", config, namedRows("applications", pills, name)),
    }));
    expect(html).toContain("<small>sent out</small>");
    expect(html).toContain(">Waiting<");
    expect(html).not.toContain(">Applied<");
    expect(html).toContain(">Rejected<");
  });

  it("a group card says its renamed unit after its big number, for any count", () => {
    const html = (unit?: string) => renderToStaticMarkup(createElement(GroupCard, {
      group: { id: "g", memberIds: ["callbacks"], rows: { stats: [{ card: "callbacks", key: "interviews" }] } },
      data: { rowsOf: () => [{ key: "interviews", label: "Interviews, all time", value: 1 }], titleOf: (id) => id, ownKeys: () => [] },
      title: "Recruiting", icon: null, unit,
    }));
    expect(html()).toContain("<small>interview, all time</small>");
    expect(html("calls")).toContain("<small>calls</small>");
  });
});

describe("the picker's pill fields", () => {
  it("gives each status pill shown now its own field, its built-in label as the placeholder", () => {
    const html = renderToStaticMarkup(createElement(StatsPicker, {
      options: [{ card: "applications", title: "Applications", stats: [{ key: "statuses", label: "Applications by status" }] }],
      value: null, defaults: [{ card: "applications", key: "statuses" }], onChange: () => {},
      labels: { of: () => [{ of: "Applied", name: "Sent", placeholder: "Applied" }, { of: "Rejected", name: "", placeholder: "Rejected" }], onChange: () => {}, renamed: true },
    }));
    expect(html.match(/<input[^>]*type="text"[^>]*>/g)).toHaveLength(2);
    expect(html).toContain('value="Sent"');
    expect(html).toContain('placeholder="Rejected"');
    expect(html).toContain('aria-label="What Rejected says on the card"');
  });
});

describe("cards with no stat picks", () => {
  it("rename their title and unit, and Recurring Reminders its Next line, never the text that says what they open", () => {
    const config = withCardName(withCardName({}, "contacts", null, "People"), "recurring", "next", "Up next");
    expect(cardNames(config)).toEqual({ contacts: { title: "People" }, recurring: { rows: { next: "Up next" } } });
    expect(withCardName(config, "contacts", "about", "X")).toBe(config);
    expect(cardNames(withCardName(config, "recurring", { unit: true }, "nudges")).recurring?.unit).toBe("nudges");
  });
});
