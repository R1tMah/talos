// 11B: Chat's receipts. Every card maps to one ReceiptView (docs/chat/receipt-contract.md);
// a saved write renders as a compact record (title, value, date, View entry, Undo) built only
// from the server's confirmed receipt; journal receipts never carry the words; an estimate
// reads as one; answered questions collapse instead of saying "Saved" twice; View entry only
// where the user can open the screen. Synthetic values only.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@anthropic-ai/sdk", async () => (await import("../helpers/model")).sdkMock);
vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) };
});

import { ReceiptCard } from "@/components/ReceiptCard";
import { ResultCard, type CardHandlers } from "@/components/ResultCard";
import type { ChatCard } from "@/lib/agent/cards";
import { commitCard } from "@/lib/agent/run";
import { receiptHref } from "@/lib/chat/receiptHref";
import { receiptOf } from "@/lib/chat/receiptOf";
import { replyGroups } from "@/lib/chat/replyGroups";
import { fakeDb, proposals, TODAY } from "../helpers/fakeDb";

const handlers = (over: Partial<CardHandlers> = {}): CardHandlers => ({
  undo: () => {}, choose: () => {}, save: () => {}, edit: () => {}, confirm: () => {}, cancel: () => {}, fill: () => {},
  pickTab: () => {}, tabs: [], saveEod: () => {}, dismiss: () => {}, ...over,
});

const application: ChatCard = {
  kind: "saved", label: "Application: Acme Rockets, Platform Engineer (Applied, Dec 27)", actionId: "a1", tab: "applications",
  view: { title: "Application saved", value: "Acme Rockets — Platform Engineer", detail: "Applied · Dec 27", recordId: "job-1" },
};
const weight: ChatCard = {
  kind: "saved", label: "Weight 170.2 lb, Dec 27", actionId: "a2", tab: "weight",
  view: { title: "Weight saved", value: "170.2 lb", detail: "Dec 27", date: "2026-12-27" },
};
const estimate: ChatCard = {
  kind: "saved", label: "lentil soup (est.): 380 cal (320–440), 18 g protein (14–22)", actionId: "a3", tab: "nutrition",
  view: { title: "Food saved", value: "lentil soup", detail: "~380 cal (320–440) · ~18 g protein (14–22) · Dec 27", date: "2026-12-27", estimate: true },
};
const journal: ChatCard = {
  kind: "saved", label: "Personal journal, Dec 27", actionId: "a4",
  journal: { status: "saved", destination: { key: "personal", label: "Personal journal" }, date: "2026-12-27", actionId: "a4", noteId: "n1" },
};

describe("receiptOf: every card kind maps to one state", () => {
  it("maps each kind to its state and source", () => {
    const cases: [ChatCard, string, string][] = [
      [application, "saved", "code"],
      [{ ...weight, undone: true } as ChatCard, "undone", "code"],
      [{ kind: "journal_pick", receipt: { status: "needs_category", destination: null, date: TODAY, actionId: null, noteId: null }, options: [] }, "needs_input", "code"],
      [{ kind: "unsure", options: [] }, "needs_input", "model"],
      [{ kind: "missing", title: "Application: Acme", missing: [], proposalId: "p" }, "needs_input", "code"],
      [{ kind: "ask", text: "Anything else?", step: 1, of: 2 }, "needs_input", "code"],
      [{ kind: "quick_log" }, "needs_input", "code"],
      [{ kind: "warning", detail: "Big jump", proposalId: "p", text: "x" }, "confirmation", "code"],
      [{ kind: "confirm", title: "Update Acme application?", changes: [], proposalId: "p" }, "confirmation", "code"],
      [{ kind: "estimate", name: "soup", date: TODAY, caloriesLow: 1, caloriesHigh: 2, proteinLow: 1, proteinHigh: 2, proposalId: "p" }, "confirmation", "model"],
      [{ kind: "eod", date: TODAY, notes: [], spending: [], proposalId: "p" }, "confirmation", "model"],
      [{ kind: "left", date: TODAY, cal: 1, calTarget: 2, protein: 1, proteinTarget: 2 }, "summary", "code"],
      [{ kind: "today_status", date: TODAY }, "summary", "code"],
      [{ kind: "week_status", from: TODAY, to: TODAY, days: 7 }, "summary", "code"],
      [{ kind: "failed" }, "error", "code"],
    ];
    for (const [card, state, source] of cases) expect(receiptOf(card), card.kind).toMatchObject({ state, source });
  });

  it("a saved card reads from its view: title, value, detail, where it lives", () => {
    expect(receiptOf(application)).toMatchObject({
      title: "Application saved", value: "Acme Rockets — Platform Engineer", detail: "Applied · Dec 27", tab: "applications", recordId: "job-1", canUndo: true,
    });
    expect(receiptOf(estimate).estimate).toBe(true);
    expect(receiptOf(weight).estimate).toBeUndefined();
  });

  it("an older card with no view (Chat history) still reads, from its label", () => {
    expect(receiptOf({ kind: "saved", label: "Subscription Stream Box, $9.99/mo", actionId: "a9" })).toMatchObject({
      state: "saved", title: "Saved", value: "Subscription Stream Box, $9.99/mo",
    });
  });

  it("a journal receipt names the journal and the day, never the words", () => {
    const v = receiptOf(journal);
    expect(v).toMatchObject({ title: "Journal entry saved", value: "Personal journal", date: "2026-12-27", journalKey: "personal" });
    expect(v.detail).toBeUndefined();
    expect(JSON.stringify(v)).not.toMatch(/body|text/i);
  });

  it("Undo is offered only for a write with an action (or a calendar event), and never once undone", () => {
    expect(receiptOf({ kind: "saved", label: "Portfolio: added card X", actionId: null }).canUndo).toBe(false);
    expect(receiptOf({ ...weight, undone: true } as ChatCard).canUndo).toBe(false);
    expect(receiptOf({ kind: "saved", label: "Calendar: mock, Dec 28", actionId: null, googleEvent: { calendarId: "primary", eventId: "e" } }).canUndo).toBe(true);
  });
});

describe("receiptHref: View entry only where the screen is known and openable", () => {
  const all = new Set(["applications", "weight", "nutrition", "personal", "journal"]);
  it("goes to the record's own screen", () => {
    expect(receiptHref(receiptOf(application), all)).toBe("/tabs/applications/job-1");
    expect(receiptHref(receiptOf(estimate), all)).toBe("/tabs/nutrition?date=2026-12-27");
    expect(receiptHref(receiptOf(weight), all)).toBe("/tabs/weight");
    expect(receiptHref(receiptOf(journal), all)).toBe("/tabs/personal");
  });
  it("a custom journal opens that journal; Work needs the owner's Work chip", () => {
    const custom = receiptOf({ ...journal, journal: { ...(journal as Extract<ChatCard, { kind: "saved" }>).journal!, destination: { key: "j-9", label: "Dreams" } } } as ChatCard);
    expect(receiptHref(custom, all)).toBe("/tabs/journals/j-9");
    const work = receiptOf({ ...journal, journal: { ...(journal as Extract<ChatCard, { kind: "saved" }>).journal!, destination: { key: "journal", label: "Work Journal" } } } as ChatCard);
    expect(receiptHref(work, new Set(["personal"]))).toBeNull();
    expect(receiptHref(work, all)).toBe("/tabs/journals?category=work");
  });
  it("none when the tracker is hidden, archived or gated, when undone, or when no screen is known", () => {
    expect(receiptHref(receiptOf(application), new Set(["weight"]))).toBeNull();
    expect(receiptHref(receiptOf({ ...weight, undone: true } as ChatCard), all)).toBeNull();
    expect(receiptHref(receiptOf({ ...application, view: { title: "Application saved", value: "Acme" } } as ChatCard), all)).toBeNull();
    expect(receiptHref(receiptOf({ kind: "saved", label: "Run 3 mi", actionId: "a", tab: "runs" }), new Set(["runs"]))).toBeNull();
  });
});

describe("replyGroups: receipts together, TALOS only on a model's reading", () => {
  it("puts consecutive receipts in one list and gives the avatar to the first model card", () => {
    const left: ChatCard = { kind: "left", date: TODAY, cal: 1, calTarget: 2, protein: 1, proteinTarget: 2 };
    const unsure: ChatCard = { kind: "unsure", options: [] };
    const groups = replyGroups([application, weight, left, unsure, estimate, unsure], (c) => c);
    expect(groups.map((g) => (g.type === "receipts" ? `receipts:${g.items.length}` : `${g.item.kind}:${g.talos}`))).toEqual([
      "receipts:2", "left:false", "unsure:true", "receipts:1", "unsure:false",
    ]);
  });
  it("a reply of only receipts carries no TALOS identity at all", () => {
    expect(replyGroups([application, weight], (c) => c).every((g) => g.type === "receipts")).toBe(true);
  });
});

describe("rendering", () => {
  it("a saved write: check, title, value, date, View entry and Undo; no avatar, no TALOS, no 'Saved:' prose", () => {
    const html = renderToStaticMarkup(createElement(ResultCard, { card: application, on: handlers({ openable: new Set(["applications"]) }) }));
    expect(html).toContain("Application saved");
    expect(html).toContain("Acme Rockets — Platform Engineer");
    expect(html).toContain("Applied · Dec 27");
    expect(html).toContain('href="/tabs/applications/job-1"');
    expect(html).toContain(">View entry<");
    expect(html).toContain(">Undo<");
    expect(html).not.toMatch(/TALOS|Saved:|holo/);
  });

  it("the day sits once, in the heading's corner; the detail line drops it, older views included", () => {
    expect(receiptOf(weight).detail).toBeUndefined();
    expect(receiptOf(estimate).detail).toBe("~380 cal (320–440) · ~18 g protein (14–22)");
    const html = renderToStaticMarkup(createElement(ResultCard, { card: estimate }));
    expect(html).toMatch(/class="receipt-head".*class="receipt-date num">Dec 27</s);
    expect(html.match(/Dec 27/g)).toHaveLength(1);
  });

  it("an estimate is marked as one; an exact entry isn't", () => {
    expect(renderToStaticMarkup(createElement(ResultCard, { card: estimate }))).toContain(">Estimate<");
    expect(renderToStaticMarkup(createElement(ResultCard, { card: weight }))).not.toContain("Estimate");
  });

  it("undone: the value struck, 'Undone' in place of the buttons", () => {
    const html = renderToStaticMarkup(createElement(ResultCard, { card: { ...weight, undone: true } as ChatCard, on: handlers({ openable: new Set(["weight"]) }) }));
    expect(html).toContain(">Undone<");
    expect(html).toContain("rc-strike");
    expect(html).not.toMatch(/>Undo<|View entry/);
  });

  it("read-only (Chat history): no buttons, no links", () => {
    const html = renderToStaticMarkup(createElement(ResultCard, { card: application }));
    expect(html).not.toMatch(/<button|<a /);
  });

  it("a long value is kept whole, for the card to wrap", () => {
    const long = "Interplanetary Logistics Cooperative of the Outer Belt — Senior Staff Reliability Engineer, Observability";
    const html = renderToStaticMarkup(createElement(ReceiptCard, { view: receiptOf({ ...application, view: { title: "Application saved", value: long } } as ChatCard) }));
    expect(html).toContain(long);
  });

  it("'Which journal?' answered collapses without a second 'Saved'; cancelled says nothing was saved", () => {
    const pick: ChatCard = { kind: "journal_pick", receipt: { status: "needs_category", destination: null, date: TODAY, actionId: null, noteId: null }, options: [{ key: "personal", label: "Personal" }] };
    const saved = renderToStaticMarkup(createElement(ResultCard, { card: { ...pick, resolved: "saved" } as ChatCard, on: handlers() }));
    expect(saved).toContain("Which journal should this go in?");
    expect(saved).not.toMatch(/Saved|<button/);
    const cancelled = renderToStaticMarkup(createElement(ResultCard, { card: { ...pick, resolved: "cancelled" } as ChatCard, on: handlers() }));
    expect(cancelled).toContain("Cancelled. Nothing was saved.");
  });

  it("an open question keeps its buttons", () => {
    const html = renderToStaticMarkup(createElement(ResultCard, { card: { kind: "confirm", title: "Update Acme application?", changes: [], proposalId: "p" }, on: handlers() }));
    expect(html).toContain(">Confirm<");
  });
});

describe("a part that wasn't saved is never shown as saved", () => {
  it("an estimate whose spending failed: the food's receipt, then a failure, not a second check", async () => {
    const f = fakeDb({ rpc: { log_spending: () => null } });
    const cards = await commitCard(
      "log_food_estimate",
      { date: TODAY, description: "bean burrito", calories_low: 500, calories_high: 700, protein_low: 20, protein_high: 30, price: 8.25 },
      { db: f.db, archived: new Set() },
      proposals().propose,
      { left: false },
    );
    expect(cards.map((c) => c.kind)).toEqual(["saved", "failed"]);
    expect(cards[1]).toEqual({ kind: "failed", message: "Spending $8.25 wasn't saved." });
  });
});

describe("tools set their receipts from the stored row", () => {
  it("an application: company and role, status and date, and its id for View entry", async () => {
    const row = { id: "job-7", company: "Acme Rockets", position: "Platform Engineer", status: "Applied", applied_date: "2026-12-27" };
    const f = fakeDb({ rpc: { save_application: () => ({ status: "saved", row, action_id: "act-app" }) } });
    const [card] = await commitCard(
      "add_application", { company: "Acme Rockets", position: "Platform Engineer", applied_date: "2026-12-27", status: "Applied" },
      { db: f.db, archived: new Set() }, proposals().propose,
    );
    expect(card).toMatchObject({
      kind: "saved", actionId: "act-app", tab: "applications",
      view: { title: "Application saved", value: "Acme Rockets — Platform Engineer", detail: "Applied", date: "2026-12-27", recordId: "job-7" },
    });
  });

  it("a status update says what it changed to, on the same record", async () => {
    const row = { id: "job-7", company: "Acme Rockets", position: "Platform Engineer", status: "Interviewing", applied_date: "2026-12-20" };
    const f = fakeDb({ rpc: { update_application: () => ({ status: "saved", row, action_id: "act-up" }) } });
    const [card] = await commitCard(
      "apply_application_update",
      { id: "job-7", company: "Acme Rockets", position: "Platform Engineer", applied_date: "2026-12-20", status: "Interviewing", resume_name: null },
      { db: f.db, archived: new Set() }, proposals().propose,
    );
    expect(card).toMatchObject({
      kind: "saved", actionId: "act-up",
      view: { title: "Application updated", value: "Acme Rockets — Platform Engineer", detail: "Status: Interviewing", recordId: "job-7" },
    });
  });

  it("a weigh-in: the weight and its day", async () => {
    const f = fakeDb({ rpc: { save_weight: () => ({ status: "saved", row: { weight_lb: 170.24, logical_date: "2026-12-27" }, action_id: "act-w" }) } });
    const [card] = await commitCard("log_weight", { date: "2026-12-27", weight_lb: 170.24, note: null }, { db: f.db, archived: new Set() }, proposals().propose);
    expect(card).toMatchObject({ kind: "saved", tab: "weight", view: { title: "Weight saved", value: "170.2 lb", detail: "Dec 27", date: "2026-12-27" } });
  });
});
