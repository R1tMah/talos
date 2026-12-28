// 11C: a Chat question's answer has one truthful lifecycle. Pending → saving (nothing shown as
// saved, a second tap sends nothing) → saved (the question is replaced in place by the server's
// receipt, so no "Missing" or "Are you sure?" lingers) | retry (refused value, network: still
// open, saying why) | failed for good (closed, failure under it, no Retry that would resend the
// message). A lost response is sent again under the same proposal id or clientMsgId, so it
// replays instead of writing twice. Synthetic values only.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", async () => {
  const { createElement } = await import("react");
  return { default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) };
});

import { ResultCard, type CardHandlers } from "@/components/ResultCard";
import type { ChatCard } from "@/lib/agent/cards";
import { beginSave } from "@/lib/chat/beginSave";
import { historyCards } from "@/lib/chat/historyCards";
import { lifecycleOf } from "@/lib/chat/lifecycleOf";
import { openQuestion } from "@/lib/chat/openQuestion";
import { settleSave, UNREACHABLE } from "@/lib/chat/settleSave";
import type { Msg } from "@/lib/chatStore";

const storage = new Map<string, string>();
beforeAll(() => {
  Object.assign(globalThis, {
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => void storage.set(k, v),
      removeItem: (k: string) => void storage.delete(k),
    },
    window: new EventTarget(),
  });
});

const handlers = (over: Partial<CardHandlers> = {}): CardHandlers => ({
  undo: () => {}, choose: () => {}, save: () => {}, edit: () => {}, confirm: () => {}, cancel: () => {}, fill: () => {},
  pickTab: () => {}, tabs: [], saveEod: () => {}, dismiss: () => {}, ...over,
});

const missingRole: ChatCard = {
  kind: "missing", title: "Application: Acme Rockets", proposalId: "p-role",
  missing: [{ name: "role", label: "Role", type: "text" }],
};
const unusualWeight: ChatCard = { kind: "warning", detail: "214 lb is 40 lb above your last weigh-in.", proposalId: "p-w", text: "214" };
const estimate: ChatCard = {
  kind: "estimate", name: "lentil soup", date: "2099-01-05", caloriesLow: 320, caloriesHigh: 440, proteinLow: 14, proteinHigh: 22, proposalId: "p-est",
};
const journalPick: ChatCard = {
  kind: "journal_pick", receipt: { status: "needs_category", destination: null, date: "2099-01-05", actionId: null, noteId: null },
  options: [{ key: "personal", label: "Personal" }, { key: "uncategorized", label: "Uncategorized" }],
};
const applicationSaved: ChatCard = {
  kind: "saved", label: "Application: Acme Rockets, Platform Engineer", actionId: "act-1", tab: "applications",
  view: { title: "Application saved", value: "Acme Rockets — Platform Engineer", detail: "Applied · Jan 5", recordId: "job-1" },
};

const user = (id: string, text: string): Msg => ({ id, role: "user", text, ts: 1 });
const app = (id: string, card: ChatCard): Msg => ({ id, role: "app", card, ts: 2 });
const cardOf = (msgs: Msg[], id: string) => (msgs.find((m) => m.id === id) as Extract<Msg, { role: "app" }> | undefined)?.card;
const html = (card: ChatCard) => renderToStaticMarkup(createElement(ResultCard, { card, on: handlers({ pickJournal: () => {} }) }));

describe("beginSave: an answer starts saving once", () => {
  const msgs = [user("u1", "applied to Acme"), app("q1", missingRole)];

  it("marks the card saving with the request it will replay", () => {
    const next = beginSave(msgs, "q1", { proposalId: "p-role", values: { role: "Platform Engineer" } })!;
    expect(cardOf(next, "q1")).toMatchObject({ saving: { proposalId: "p-role", values: { role: "Platform Engineer" } } });
    expect(lifecycleOf(cardOf(next, "q1")!)).toBe("saving");
  });

  it("refuses a second tap while it saves, and a question already answered or cancelled", () => {
    const saving = beginSave(msgs, "q1", { proposalId: "p-role" })!;
    expect(beginSave(saving, "q1", { proposalId: "p-role" })).toBeNull();
    expect(beginSave([app("q2", { ...unusualWeight, resolved: "saved" })], "q2", { proposalId: "p-w" })).toBeNull();
    expect(beginSave([app("q3", { ...missingRole, resolved: "cancelled" })], "q3", { proposalId: "p-role" })).toBeNull();
    expect(beginSave([app("r1", applicationSaved)], "r1", { proposalId: "x" })).toBeNull();
    expect(beginSave(msgs, "gone", { proposalId: "p-role" })).toBeNull();
  });

  it("a retry clears the last error", () => {
    const retry = [app("q1", { ...missingRole, error: UNREACHABLE })];
    expect(cardOf(beginSave(retry, "q1", { proposalId: "p-role" })!, "q1")).not.toHaveProperty("error", UNREACHABLE);
  });
});

describe("settleSave: one final state", () => {
  const saving = (card: ChatCard, request: NonNullable<Extract<ChatCard, { kind: "missing" }>["saving"]> = { proposalId: "p" }) =>
    [user("u1", "applied to Acme"), app("q1", { ...card, saving: request } as ChatCard), user("u2", "later message")];

  it("a saved answer replaces the question, in place, with the server's receipt", () => {
    const next = settleSave(saving(missingRole, { proposalId: "p-role", values: { role: "Platform Engineer" } }), "q1", { type: "answered", cards: [applicationSaved] });
    expect(next.map((m) => m.id)).toEqual(["u1", "q1:0", "u2"]);
    expect(cardOf(next, "q1:0")).toEqual(applicationSaved);
    // Nothing of the question is left to imply more is needed.
    expect(next.some((m) => m.role === "app" && m.card.kind === "missing")).toBe(false);
  });

  it("a partial save keeps the not-saved part as a failure, without Retry", () => {
    const notSaved: ChatCard = { kind: "failed", message: "The linked spending wasn't saved." };
    const next = settleSave(saving(estimate), "q1", { type: "answered", cards: [applicationSaved, notSaved] });
    expect(next.slice(1, 3).map((m) => m.role === "app" && m.card)).toEqual([applicationSaved, { ...notSaved, retry: false }]);
  });

  it("a follow-up question (an edit to confirm) takes the question's place", () => {
    const followUp: ChatCard = { kind: "confirm", title: "Update Acme application?", changes: [], proposalId: "p-2" };
    const next = settleSave(saving(missingRole), "q1", { type: "answered", cards: [followUp] });
    expect(cardOf(next, "q1:0")).toEqual(followUp);
    expect(cardOf(next, "q1")).toBeUndefined();
  });

  it("a refused value keeps the question open with the reason, nothing saved", () => {
    const next = settleSave(saving(missingRole), "q1", { type: "answered", cards: [{ kind: "failed", detail: "Role is required." }], retryable: true });
    const card = cardOf(next, "q1")!;
    expect(card).toMatchObject({ kind: "missing", error: "Role is required." });
    expect(card).not.toHaveProperty("resolved");
    expect(lifecycleOf(card)).toBe("retry");
    expect(next).toHaveLength(3);
  });

  it("a final failure closes the question with the failure right under it, and no Retry", () => {
    const next = settleSave(saving(unusualWeight), "q1", { type: "answered", cards: [{ kind: "failed", detail: "This was already handled or has expired." }] });
    expect(next.map((m) => m.id)).toEqual(["u1", "q1", "q1:0", "u2"]);
    expect(cardOf(next, "q1")).toMatchObject({ resolved: "saved" });
    expect(lifecycleOf(cardOf(next, "q1")!)).toBe("answered");
    expect(cardOf(next, "q1:0")).toEqual({ kind: "failed", detail: "This was already handled or has expired.", retry: false });
  });

  it("no answer at all: open again, saying it isn't confirmed, never a receipt", () => {
    const next = settleSave(saving(unusualWeight), "q1", { type: "unreachable" });
    expect(cardOf(next, "q1")).toMatchObject({ kind: "warning", error: UNREACHABLE });
    expect(cardOf(next, "q1")).not.toHaveProperty("saving", expect.anything());
    expect(next.some((m) => m.role === "app" && m.card.kind === "saved")).toBe(false);
  });

  it("a journal try the server refused is spent; a network failure keeps the same try", () => {
    const refused = settleSave(saving(journalPick, { journal: "personal" }), "q1", { type: "answered", cards: [{ kind: "failed" }], retryable: true });
    expect(cardOf(refused, "q1")).toMatchObject({ attempt: 1, receipt: { status: "failed" }, error: "That didn't save." });
    const lost = settleSave(saving(journalPick, { journal: "personal" }), "q1", { type: "unreachable" });
    expect(cardOf(lost, "q1")).not.toHaveProperty("attempt");
  });

  it("the journal receipt that replaces the card carries the journal and day, never the words", () => {
    const receipt: ChatCard = {
      kind: "saved", label: "Personal journal, Jan 5", actionId: "a9",
      journal: { status: "saved", destination: { key: "personal", label: "Personal journal" }, date: "2099-01-05", actionId: "a9", noteId: "n9" },
    };
    const next = settleSave([user("u1", "journal: a private synthetic thought"), app("q1", { ...journalPick, saving: { journal: "personal" } })], "q1", { type: "answered", cards: [receipt] });
    const shown = renderToStaticMarkup(createElement(ResultCard, { card: cardOf(next, "q1:0")!, on: handlers() }));
    expect(shown).toContain("Personal journal");
    expect(shown).not.toContain("synthetic thought");
  });

  it("a question dismissed meanwhile still shows what the server wrote", () => {
    const next = settleSave([user("u1", "x")], "q1", { type: "answered", cards: [applicationSaved] });
    expect(next.map((m) => m.id)).toEqual(["u1", "q1:0"]);
  });
});

describe("lifecycleOf: every state is distinguishable", () => {
  it("names each", () => {
    expect(lifecycleOf(missingRole)).toBe("pending");
    expect(lifecycleOf({ ...missingRole, saving: { proposalId: "p" } })).toBe("saving");
    expect(lifecycleOf({ ...missingRole, error: "x" })).toBe("retry");
    expect(lifecycleOf(applicationSaved)).toBe("saved");
    expect(lifecycleOf({ ...applicationSaved, undone: true } as ChatCard)).toBe("undone");
    expect(lifecycleOf({ ...missingRole, resolved: "cancelled" })).toBe("cancelled");
    expect(lifecycleOf({ ...unusualWeight, resolved: "edit" })).toBe("cancelled");
    expect(lifecycleOf({ kind: "failed" })).toBe("failed");
    expect(lifecycleOf({ kind: "quick_log" })).toBe("info");
  });

  it("history from before 11C (answered, no save state) still reads as answered", () => {
    const old = { kind: "missing", title: "Application: Acme", missing: [], proposalId: "p", resolved: "filled" } as ChatCard;
    expect(lifecycleOf(old)).toBe("answered");
    expect(html(old)).toContain("rc-closed");
  });
});

describe("the cards while saving and after a failed try", () => {
  it("say Saving… with every button off, and nothing that reads as saved", () => {
    for (const card of [missingRole, unusualWeight, estimate, journalPick] as ChatCard[]) {
      const out = html({ ...card, saving: "options" in card ? { journal: "personal" } : { proposalId: "p" } } as ChatCard);
      expect(out).toContain("Saving…");
      expect(out).toContain('aria-busy="true"');
      expect(out).not.toMatch(/<button(?![^>]*disabled)[^>]*>/);
      expect(out).not.toContain("receipt");
    }
  });

  it("show why the last try didn't save, as an alert, with the buttons back", () => {
    const out = html({ ...unusualWeight, error: UNREACHABLE });
    expect(out).toContain('role="alert"');
    expect(out).toContain("it won&#x27;t save twice");
    expect(out).toContain(">Yes, save<");
    expect(out).not.toContain("disabled");
  });

  it("keep the fill-in sheet's entry point and the unusual weigh-in's Edit / Yes, save", () => {
    expect(html(missingRole)).toContain(">Fill in<");
    const w = html(unusualWeight);
    expect(w).toContain(">Yes, save<");
    expect(w).toContain(">Edit<");
    expect(html(estimate)).toContain(">Confirm<");
  });
});

describe("historyCards: Chat history shows the same one final state", () => {
  it("collapses a question once a tap on it led somewhere, and leaves an unanswered one as asked", () => {
    const answered = historyCards([missingRole], [applicationSaved]);
    expect(answered.map(lifecycleOf)).toEqual(["answered", "saved"]);
    expect(renderToStaticMarkup(createElement(ResultCard, { card: answered[0] }))).not.toContain("Missing");
    expect(historyCards([missingRole], [])).toEqual([missingRole]);
    // A journal pick's Save is its own message, so another tap's follow-up doesn't close it.
    expect(historyCards([journalPick, unusualWeight], [applicationSaved]).map(lifecycleOf)).toEqual(["pending", "answered", "saved"]);
  });
});

describe("openQuestion: a waiting question stays reachable", () => {
  it("finds the newest open question, saving included, and skips answered ones and old EOD questions", () => {
    const msgs = [
      app("a", missingRole),
      user("u", "x"),
      app("b", { ...unusualWeight, saving: { proposalId: "p" } }),
      app("c", { ...estimate, resolved: "cancelled" }),
      app("d", { kind: "ask", text: "Anything else?", step: 1, of: 2 }),
      app("e", applicationSaved),
    ];
    expect(openQuestion(msgs)).toEqual({ id: "b", title: "That doesn’t look right, are you sure?" });
    expect(openQuestion(msgs, "d")).toEqual({ id: "d", title: "Anything else?" });
    expect(openQuestion([app("e", applicationSaved)])).toBeNull();
  });
});

describe("runSave: the server's ids are the source of truth", () => {
  const fresh = async () => {
    vi.resetModules();
    const { chatStore } = await import("@/lib/chatStore");
    const { runSave } = await import("@/lib/chat/runSave");
    return { chatStore, runSave };
  };
  const answer = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

  beforeEach(() => {
    storage.clear();
    vi.useFakeTimers();
  });

  it("a response lost to the network is sent again under the same proposal: one receipt, no second write", async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(answer({ cards: [applicationSaved], replayed: true }));
    vi.stubGlobal("fetch", fetchMock);
    const { chatStore, runSave } = await fresh();
    chatStore.open("2099-01-05");
    chatStore.setMsgs(() => [user("u1", "applied to Acme"), app("q1", { ...missingRole, saving: { proposalId: "p-role", values: { role: "Platform Engineer" } } })]);
    const done = runSave("q1");
    expect(await runSave("q1")).toBeNull(); // a second start while it runs sends nothing
    await vi.runAllTimersAsync();
    expect(await done).toEqual([applicationSaved]);
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));
    expect(bodies).toEqual([
      { proposalId: "p-role", values: { role: "Platform Engineer" } },
      { proposalId: "p-role", values: { role: "Platform Engineer" } },
    ]);
    expect(chatStore.msgs().map((m) => m.id)).toEqual(["u1", "q1:0"]);
  });

  it("no answer at all: the card is open again, not saved, and says so", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const { chatStore, runSave } = await fresh();
    chatStore.open("2099-01-06");
    chatStore.setMsgs(() => [app("q1", { ...unusualWeight, saving: { proposalId: "p-w" } })]);
    const done = runSave("q1");
    await vi.runAllTimersAsync();
    expect(await done).toBeNull();
    expect(cardOf(chatStore.msgs(), "q1")).toMatchObject({ kind: "warning", error: UNREACHABLE });
  });

  it("waits out a commit still in progress instead of calling it failed", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(answer({ cards: [], status: "working" }))
      .mockResolvedValueOnce(answer({ cards: [applicationSaved], replayed: true }));
    vi.stubGlobal("fetch", fetchMock);
    const { chatStore, runSave } = await fresh();
    chatStore.open("2099-01-07");
    chatStore.setMsgs(() => [app("q1", { ...unusualWeight, saving: { proposalId: "p-w" } })]);
    const done = runSave("q1");
    await vi.runAllTimersAsync();
    await done;
    expect(chatStore.msgs().map((m) => m.role === "app" && m.card.kind)).toEqual(["saved"]);
  });

  it("a journal pick whose response was lost fetches the reply under the same id, never re-saving", async () => {
    const receipt: ChatCard = {
      kind: "saved", label: "Personal journal, Jan 5", actionId: "a9",
      journal: { status: "saved", destination: { key: "personal", label: "Personal journal" }, date: "2099-01-05", actionId: "a9", noteId: "n9" },
    };
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(answer({ status: "done", cards: [receipt] }));
    vi.stubGlobal("fetch", fetchMock);
    const { chatStore, runSave } = await fresh();
    chatStore.open("2099-01-08");
    chatStore.setMsgs(() => [user("u1", "journal: synthetic words"), app("q1", { ...journalPick, saving: { journal: "personal" } })]);
    const done = runSave("q1");
    await vi.runAllTimersAsync();
    await done;
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ clientMsgId: "q1:journal:0", journal: "personal", journalDate: "2099-01-05" });
    expect(fetchMock.mock.calls[1][0]).toBe("/api/chat?clientMsgId=q1%3Ajournal%3A0");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(chatStore.msgs().map((m) => m.id)).toEqual(["u1", "q1:0"]);
  });
});
