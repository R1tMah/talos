// 11A: where a Chat journal entry goes is the user's choice, decided by code before any model
// call. A bare "journal:" asks (never Work), Work is the owner's alone, a receipt names the
// destination and date and never the words, and the model can no longer file to a journal.
// Synthetic text only.

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@anthropic-ai/sdk", async () => (await import("../helpers/model")).sdkMock);

import type { ChatCard } from "@/lib/agent/cards";
import type { JournalReceipt } from "@/lib/agent/JournalReceipt";
import { journalRoute } from "@/lib/agent/journalRoute";
import { run } from "@/lib/agent/run";
import { MODEL_TOOLS } from "@/lib/agent/tools";
import { NO_MATCH } from "@/lib/agent/tools/NO_MATCH";
import type { Ctx } from "@/lib/agent/tools/Ctx";
import type { CustomJournal } from "@/lib/journals";
import { budgetOf, ctxFor, fakeDb, proposals, TODAY } from "../helpers/fakeDb";
import { model } from "../helpers/model";

const DREAMS: CustomJournal = { id: "11111111-1111-4111-8111-111111111111", name: "Dreams" };
const BOOKS: CustomJournal = { id: "22222222-2222-4222-8222-222222222222", name: "Books" };

async function send(text: string, over: Partial<Ctx> = {}, db = fakeDb()) {
  const p = proposals();
  const res = await run(ctxFor(text, db.db, over), 0.85, p.propose);
  return { ...res, writes: db.writes(), stored: p.stored };
}

const pick = (cards: ChatCard[]) => {
  const c = cards[0];
  if (c?.kind !== "journal_pick") throw new Error(`expected a journal_pick card, got ${JSON.stringify(c)}`);
  return c;
};

beforeEach(() => model.reset());

describe("a bare journal: asks, and never means Work", () => {
  it("beta account: asks, writes nothing, stores no proposal, no model call; Work isn't offered", async () => {
    const r = await send("journal: synthetic entry one", { owner: false, customJournals: [DREAMS] });
    expect(r.writes).toEqual([]);
    expect(r.stored.size).toBe(0);
    expect(model.requests).toHaveLength(0);
    const card = pick(r.cards);
    expect(card.options).toEqual([
      { key: "uncategorized", label: "Uncategorized" },
      { key: "personal", label: "Personal" },
      { key: DREAMS.id, label: "Dreams" },
    ]);
    expect(card.receipt).toEqual({ status: "needs_category", destination: null, date: TODAY, actionId: null, noteId: null });
    expect(JSON.stringify(card)).not.toContain("synthetic");
  });

  it("owner: asks too, with Work among the choices", async () => {
    const r = await send("journal: synthetic entry two", { owner: true });
    expect(r.writes).toEqual([]);
    expect(pick(r.cards).options.map((o) => o.key)).toEqual(["uncategorized", "personal", "journal"]);
  });

  it("work journal: saves to Work for the owner, and asks anyone else", async () => {
    const owner = await send("work journal: synthetic standup", { owner: true });
    expect(owner.writes[0]).toMatchObject({ fn: "add_note", args: { p_kind: "journal", p_body: "synthetic standup" } });
    const beta = await send("work journal: synthetic standup", { owner: false });
    expect(beta.writes).toEqual([]);
    expect(pick(beta.cards).options.map((o) => o.key)).not.toContain("journal");
  });

  it("the Work Journal chip, sent by a beta account, asks instead of saving to Work", async () => {
    const r = await send("synthetic chip entry", { owner: false, tab: "journal" });
    expect(r.writes).toEqual([]);
    expect(pick(r.cards).options.map((o) => o.key)).not.toContain("journal");
  });

  it("a journal label under another chip never reaches the model", async () => {
    const r = await send("journal: synthetic run day", { tab: "runs" });
    expect(model.requests).toHaveLength(0);
    pick(r.cards);
  });

  it("a message that only starts with the word isn't a journal entry", () => {
    expect(journalRoute(ctxFor("journaling helped today", fakeDb().db))).toBeNull();
  });
});

describe("explicit categories save directly", () => {
  it.each([
    ["personal: synthetic a", "personal", "synthetic a"],
    ["Personal journal - synthetic b", "personal", "synthetic b"],
    ["diary: synthetic c", "personal", "synthetic c"],
  ])("%s", async (text, kind, body) => {
    const r = await send(text, { owner: false });
    expect(model.requests).toHaveLength(0);
    expect(r.writes).toEqual([expect.objectContaining({ fn: "add_note", args: expect.objectContaining({ p_kind: kind, p_body: body }) })]);
  });

  it("a custom journal's exact name, any case", async () => {
    const r = await send("dreams: synthetic flight", { customJournals: [DREAMS, BOOKS] });
    expect(r.writes[0]).toMatchObject({ fn: "add_note", args: { p_kind: "custom", p_journal_id: DREAMS.id, p_body: "synthetic flight" } });
  });

  it("the Personal Journal chip saves the whole message, its first word kept", async () => {
    const r = await send("Personal thoughts, synthetic", { tab: "personal" });
    expect(r.writes[0]).toMatchObject({ args: { p_kind: "personal", p_body: "Personal thoughts, synthetic" } });
  });
});

describe("custom names that collide", () => {
  const TWIN: CustomJournal = { id: "33333333-3333-4333-8333-333333333333", name: "dreams " };

  it("two journals with the same name ask, and the picker tells them apart", async () => {
    const r = await send("Dreams: synthetic twin", { customJournals: [DREAMS, TWIN] });
    expect(r.writes).toEqual([]);
    const labels = pick(r.cards).options.filter((o) => o.key === DREAMS.id || o.key === TWIN.id).map((o) => o.label);
    expect(labels).toEqual(["Dreams", "dreams (2)"]);
  });

  it("a longer name isn't mistaken for a shorter one", async () => {
    const short: CustomJournal = { id: "44444444-4444-4444-8444-444444444444", name: "Dream" };
    const r = await send("Dreams: synthetic", { customJournals: [short, DREAMS] });
    expect(r.writes[0]).toMatchObject({ args: { p_journal_id: DREAMS.id } });
  });
});

describe("the picker's answer", () => {
  const TEXT = "journal: synthetic line one\nline two\n\n  indented three";
  const BODY = "synthetic line one\nline two\n\n  indented three";

  it("Uncategorized saves the exact bytes, line breaks included, once", async () => {
    const r = await send(TEXT, { journal: "uncategorized" });
    expect(r.writes).toEqual([expect.objectContaining({ fn: "add_note", args: expect.objectContaining({ p_kind: "uncategorized", p_body: BODY }) })]);
  });

  it("a custom journal by id", async () => {
    const r = await send(TEXT, { journal: DREAMS.id, customJournals: [DREAMS] });
    expect(r.writes[0]).toMatchObject({ args: { p_kind: "custom", p_journal_id: DREAMS.id, p_body: BODY } });
    expect(r.cards[0]).toMatchObject({ kind: "saved", label: `Dreams, Oct 11`, journal: { status: "saved", destination: { key: DREAMS.id, label: "Dreams" } } });
  });

  it("Work picked by a beta account (by hand) saves nothing and asks again", async () => {
    const r = await send(TEXT, { journal: "journal", owner: false });
    expect(r.writes).toEqual([]);
    expect(pick(r.cards).options.map((o) => o.key)).not.toContain("journal");
  });

  it("keeps the day it was asked on (yesterday, after the 4am change), but no older", async () => {
    const yesterday = await send(TEXT, { journal: "personal", journalDate: "2026-10-10" });
    expect(yesterday.writes[0]).toMatchObject({ args: { p_date: "2026-10-10" } });
    const old = await send(TEXT, { journal: "personal", journalDate: "2026-09-01" });
    expect(old.writes[0]).toMatchObject({ args: { p_date: TODAY } });
  });

  it("works with AI off: no model call", async () => {
    const db = fakeDb({ rpc: { api_budget: () => budgetOf({ user_id: "friend", owner: false, ai_enabled: false }) } });
    const asked = await send(TEXT, { owner: false }, db);
    pick(asked.cards);
    const saved = await send(TEXT, { owner: false, journal: "personal" }, db);
    expect(model.requests).toHaveLength(0);
    expect(saved.cards[0]).toMatchObject({ kind: "saved" });
  });
});

describe("receipts never repeat the words", () => {
  it("names destination and date only", async () => {
    const r = await send("personal: synthetic secret words", { owner: false });
    expect(r.cards[0]).toMatchObject({ kind: "saved", label: "Personal journal, Oct 11" });
    expect(JSON.stringify(r.cards)).not.toContain("secret");
  });

  it("with private journals on, the body is sealed and the receipt has no words", async () => {
    const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    const key = btoa(String.fromCharCode(...raw));
    const db = fakeDb({ rpc: { private_journal_public_key: () => key } });
    const r = await send("diary: synthetic sealed words", {}, db);
    expect(String(r.writes[0].args.p_body)).toMatch(/^talos-private:v1:sealed:/);
    expect(JSON.stringify(r.cards)).not.toContain("sealed words");
    expect(r.cards[0]).toMatchObject({ label: "Personal journal, Oct 11" });
  });

  it("the receipt type carries no body", () => {
    const receipt: JournalReceipt = { status: "saved", destination: { key: "personal", label: "Personal journal" }, date: TODAY, actionId: "a", noteId: "n" };
    // @ts-expect-error a receipt has no body field
    const withBody: JournalReceipt = { ...receipt, body: "x" };
    expect(Object.keys(receipt).sort()).toEqual(["actionId", "date", "destination", "noteId", "status"]);
    expect(withBody).toBeDefined();
  });
});

describe("the model can no longer file to a journal", () => {
  it("add_note offers only content and talos, and no_match can't name a journal kind either", () => {
    const addNote = MODEL_TOOLS.find((t) => t.name === "add_note")!;
    expect((addNote.input_schema.properties as Record<string, { enum: string[] }>).kind.enum).toEqual(["content", "talos"]);
    expect(String(addNote.description)).not.toMatch(/journal:/);
    expect(NO_MATCH.name).toBe("no_match");
  });

  it("a model reading that names a journal saves nothing and points at journal:", async () => {
    model.toolCalls({ name: "add_note", input: { kind: "journal", text: "synthetic reflection", confidence: 0.99 } });
    const r = await send("synthetic reflection on the day");
    expect(r.writes).toEqual([]);
    expect(r.cards[0]).toMatchObject({ kind: "failed", detail: expect.stringContaining("journal:") });
  });

  it("a no_match candidate naming a journal is dropped, never offered", async () => {
    model.toolCalls({ name: "no_match", input: { candidates: [{ tool: "add_note", args_json: JSON.stringify({ kind: "personal", text: null }), confidence: 0.6 }] } });
    const r = await send("synthetic musings");
    expect(r.writes).toEqual([]);
    expect(r.stored.size).toBe(0);
    expect(r.cards[0]).toMatchObject({ kind: "failed", detail: expect.stringContaining("journal:") });
  });

  it("content and talos notes still route through the model", async () => {
    model.toolCalls({ name: "add_note", input: { kind: "content", text: "a video about lighthouses", confidence: 0.95 } });
    const r = await send("idea: a video about lighthouses");
    expect(r.writes[0]).toMatchObject({ args: { p_kind: "content", p_body: "a video about lighthouses" } });
  });
});
