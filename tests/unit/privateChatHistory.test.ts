// Private journals: Chat doesn't keep journal words. For an account with the mode on, a Chat
// "journal:" message and its "Which journal?" Save, a custom-journal-prefix message, end-of-day
// journal answers (interview and one-shot) and a journal reading waiting on a tap leave only
// PRIVATE_ENTRY in message_log, its cards, follow-ups and proposals, while the rest of a mixed
// message stays as typed. With the mode off, Chat's journal messages keep JOURNAL_ENTRY instead of
// the words (11A-05); end of day, the owner's alone, still keeps them as typed.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { b64 } from "@/lib/privateJournals/b64";

type Row = Record<string, unknown>;

const state = vi.hoisted(() => ({ db: null as unknown, extract: vi.fn() }));

vi.mock("@/lib/agent/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/agent/server")>()),
  userDb: async () => state.db,
  loadCtx: async (db: unknown, text: string) => ({
    threshold: 0.85,
    ctx: { db, text, today: "2026-12-26", meals: [], foods: [], archived: new Set(), customJournals: [{ id: "j-dreams", name: "Dreams" }] },
  }),
}));
vi.mock("@/lib/agent/eod", async (orig) => ({ ...(await orig<typeof import("@/lib/agent/eod")>()), extract: state.extract }));

const { POST: chat } = await import("@/app/api/chat/route");
const { POST: eod } = await import("@/app/api/eod/route");
const { POST: confirm } = await import("@/app/api/confirm/route");
const { proposer } = await import("@/lib/agent/server");
const { sealProposal } = await import("@/lib/privateJournals/sealProposal");

const WORDS = /parser|mom|flying|calm/i;

/** The tables the three routes use, with the private-journal key read answered by `publicKey`. */
function store(publicKey: string | null) {
  const tables: Record<string, Row[]> = {
    message_log: [], pending_proposals: [], message_followups: [], actions: [],
    settings: [{ id: 1, timezone: "America/New_York", archived_tabs: [] }],
    eod_questions: [], reminders: [],
  };
  const rpcs: { fn: string; args: Row }[] = [];
  let seq = 0;
  const from = (t: string) => {
    const rows = (tables[t] ??= []);
    const filters: ((r: Row) => boolean)[] = [];
    let patch: Row | null = null;
    let inserted: Row | null = null;
    let head = false;
    const matching = () => rows.filter((r) => filters.every((f) => f(r)));
    const finish = () => {
      if (inserted) return { data: inserted, error: null };
      if (patch) {
        const hit = matching();
        hit.forEach((r) => Object.assign(r, patch));
        return { data: hit[0] ?? null, error: null };
      }
      return { data: head ? null : matching(), error: null, count: matching().length };
    };
    const b: Row = {
      select: (_c?: string, o?: { head?: boolean }) => ((head = !!o?.head), b),
      update: (p: Row) => ((patch = p), b),
      insert: (row: Row) => {
        inserted = { id: `${t}-${++seq}`, created_at: new Date().toISOString(), used_at: null, expires_at: "9999-01-01T00:00:00Z", ...row };
        rows.push(inserted);
        return b;
      },
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
      is: (c: string, v: unknown) => (filters.push((r) => (v === null ? r[c] == null : r[c] === v)), b),
      gt: (c: string, v: string) => (filters.push((r) => String(r[c]) > v), b),
      gte: (c: string, v: string) => (filters.push((r) => String(r[c]) >= v), b),
      lte: (c: string, v: string) => (filters.push((r) => String(r[c]) <= v), b),
      order: () => b,
      limit: () => b,
      single: async () => finish(),
      maybeSingle: async () => {
        const out = finish();
        return { ...out, data: Array.isArray(out.data) ? (out.data[0] ?? null) : out.data };
      },
      then: (r: (v: unknown) => void) => r(finish()),
    };
    return b;
  };
  const rpc = async (fn: string, args: Row = {}) => {
    rpcs.push({ fn, args });
    // The owner: end of day is theirs alone for now.
    if (fn === "is_owner") return { data: true, error: null };
    if (fn === "private_journal_public_key") return { data: publicKey, error: null };
    if (fn === "add_note") return { data: { status: "saved", action_id: `act-${rpcs.length}` }, error: null };
    if (fn === "save_eod") {
      const saved = [
        ...(args.p_notes as Row[]).map((n) => ({ table: "notes", row: { kind: n.kind, body: n.body }, action_id: `act-n-${rpcs.length}` })),
        ...(args.p_spending as Row[]).map((s) => ({ table: "spending", row: s, action_id: `act-s-${rpcs.length}` })),
      ];
      return { data: { status: "saved", saved }, error: null };
    }
    return { data: null, error: null };
  };
  return { db: { from, rpc }, tables, rpcs };
}

async function publicKey() {
  const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  return b64.encode(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
}

const post = (body: unknown) => new Request("http://test/api", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
const cards = async (res: Response) => (await res.json()).cards as Row[];
const kept = (s: ReturnType<typeof store>) => JSON.stringify([s.tables.message_log, s.tables.pending_proposals, s.tables.message_followups, s.tables.actions]);
const savedBodies = (s: ReturnType<typeof store>) => s.rpcs.flatMap((r) =>
  r.fn === "add_note" ? [r.args.p_body] : r.fn === "save_eod" ? (r.args.p_notes as Row[]).map((n) => n.body) : []);

const ONE_SHOT = { work_journal: "shipped the parser", personal_journal: null, content_idea: "a video about lighthouse keepers", talos_idea: null, spending: [{ amount: 12, what: "lunch", category: "Food" }] };

/** Every Chat path that can carry journal words, start to finish. */
async function sendAll() {
  // A bare "journal:" asks which journal; Save sends the message again with the one picked.
  const asked = await cards(await chat(post({ text: "journal: shipped the parser", clientMsgId: "c-journal" })));
  expect(asked[0]).toMatchObject({ kind: "journal_pick", receipt: { status: "needs_category" } });
  await chat(post({ text: "journal: shipped the parser", clientMsgId: "c-journal:journal:0", journal: "personal", journalDate: (asked[0].receipt as Row).date }));
  await chat(post({ text: "Dreams: flying over the lake again", clientMsgId: "c-custom" }));
  await chat(post({ text: "called mom, felt calm", clientMsgId: "c-chip", tab: "personal" }));
  const interview = await cards(await eod(post({
    clientMsgId: "e-interview",
    answers: [
      { target: "journal", text: "shipped the parser" },
      { target: "personal", text: "called mom, felt calm" },
      { target: "content", text: "a video about routers" },
    ],
  })));
  await confirm(post({ proposalId: interview[0].proposalId }));
  state.extract.mockResolvedValueOnce(ONE_SHOT);
  const oneShot = await cards(await eod(post({ clientMsgId: "e-oneshot", text: "shipped the parser, a video about lighthouse keepers, $12 lunch" })));
  await confirm(post({ proposalId: oneShot[0].proposalId }));
}

describe("Chat history with private journals on", () => {
  let s: ReturnType<typeof store>;
  beforeEach(async () => {
    s = store(await publicKey());
    state.db = s.db;
    state.extract.mockReset();
  });

  it("keeps no journal words in message_log, its cards, follow-ups, proposals or actions", async () => {
    await sendAll();
    expect(kept(s)).not.toMatch(WORDS);
    // The entries themselves were saved, sealed.
    const content = (b: unknown) => /routers|lighthouse/.test(String(b));
    expect(savedBodies(s).filter(content)).toEqual(["a video about routers", "a video about lighthouse keepers"]);
    const journals = savedBodies(s).filter((b) => !content(b));
    expect(journals).toHaveLength(6);
    expect(journals.every((b) => String(b).startsWith("talos-private:v1:sealed:"))).toBe(true);
    expect(s.tables.actions).toEqual([]);
  });

  it("shows the placeholder in Chat history, and keeps the rest of a mixed message as typed", async () => {
    await sendAll();
    const log = Object.fromEntries(s.tables.message_log.map((m) => [m.client_msg_id, m]));
    expect(log["c-journal"].text).toBe("journal: Private journal entry");
    expect(log["c-journal:journal:0"].text).toBe("journal: Private journal entry");
    expect(log["c-custom"].text).toBe("Dreams: Private journal entry");
    expect(log["c-chip"].text).toBe("Private journal entry");
    expect(log["c-journal"].response).toMatchObject({ cards: [{ kind: "journal_pick" }] });
    expect(log["c-journal:journal:0"].response).toMatchObject({ cards: [{ kind: "saved", label: "Personal journal, Dec 26", actionId: expect.any(String) }] });
    expect(log["c-custom"].response).toMatchObject({ cards: [{ label: "Dreams, Dec 26" }] });
    expect(log["e-interview"].text).toBe("EOD\nWork journal: Private journal entry\nPersonal journal: Private journal entry\nContent idea: a video about routers");
    expect(log["e-oneshot"].text).toBe("EOD: Private journal entry, a video about lighthouse keepers, $12 lunch");
    const followups = s.tables.message_followups.flatMap((f) => (f.cards as Row[]).map((c) => c.label));
    expect(followups).toEqual(expect.arrayContaining([expect.stringMatching(/^Work journal, \w{3} \d+$/), expect.stringMatching(/^Personal journal, \w{3} \d+$/), "Content idea: a video about routers"]));
  });

  it("a journal reading waiting on a tap (as Chat stores it) is sealed, and its card says the placeholder once tapped", async () => {
    const id = await proposer(s.db as never, "m-tap", (t, r) => sealProposal(s.db as never, t, r))("add_note", { kind: "personal", date: "2026-12-26", body: "called mom, felt calm" }, true);
    expect(JSON.stringify(s.tables.pending_proposals)).not.toMatch(WORDS);
    const out = await cards(await confirm(post({ proposalId: id })));
    expect(out).toMatchObject([{ kind: "saved", label: "Personal journal, Dec 26", actionId: expect.any(String) }]);
    expect(String(savedBodies(s)[0])).toMatch(/^talos-private:v1:sealed:/);
  });

  it("a one-shot the model couldn't split keeps only the placeholder", async () => {
    state.extract.mockResolvedValueOnce(null);
    await eod(post({ clientMsgId: "e-fail", text: "shipped the parser" }));
    expect(s.tables.message_log[0].text).toBe("EOD: Private journal entry");
    expect(kept(s)).not.toMatch(WORDS);
  });
});

describe("Chat history with private journals off", () => {
  let s: ReturnType<typeof store>;
  beforeEach(() => {
    s = store(null);
    state.db = s.db;
    state.extract.mockReset();
  });

  it("keeps Chat's journal words out of history too, and the rest as typed", async () => {
    await sendAll();
    const log = Object.fromEntries(s.tables.message_log.map((m) => [m.client_msg_id, m]));
    expect(log["c-journal"].text).toBe("journal: Journal entry");
    expect(log["c-journal:journal:0"].text).toBe("journal: Journal entry");
    expect(log["c-custom"].text).toBe("Dreams: Journal entry");
    expect(log["c-chip"].text).toBe("Journal entry");
    expect(log["c-journal:journal:0"].response).toMatchObject({ cards: [{ label: "Personal journal, Dec 26" }] });
    expect(JSON.stringify([log["c-journal"], log["c-journal:journal:0"], log["c-custom"], log["c-chip"]])).not.toMatch(WORDS);
    expect(log["e-interview"].text).toBe("EOD\nWork journal: shipped the parser\nPersonal journal: called mom, felt calm\nContent idea: a video about routers");
    expect(log["e-oneshot"].text).toBe("EOD: shipped the parser, a video about lighthouse keepers, $12 lunch");
    expect(JSON.stringify(s.tables.pending_proposals)).toContain("shipped the parser");
    expect(savedBodies(s)).toEqual(expect.arrayContaining(["shipped the parser", "flying over the lake again", "called mom, felt calm"]));
    const followups = s.tables.message_followups.flatMap((f) => (f.cards as Row[]).map((c) => c.label));
    expect(followups).toEqual(expect.arrayContaining([expect.stringMatching(/^Work journal, \w{3} \d+$/), expect.stringMatching(/^Personal journal, \w{3} \d+$/)]));
  });
});

describe("Which journal? Save, through /api/chat", () => {
  const TEXT = "journal: synthetic first line\nsecond line\n\n  third";
  beforeEach(() => {
    state.extract.mockReset();
  });

  it("asks without a proposal, then saves the exact bytes once however often Save is resent", async () => {
    const s = store(null);
    state.db = s.db;
    const asked = await cards(await chat(post({ text: TEXT, clientMsgId: "m1" })));
    expect(asked[0]).toMatchObject({ kind: "journal_pick" });
    expect(s.tables.pending_proposals).toEqual([]);
    expect(s.rpcs.filter((r) => r.fn === "add_note")).toEqual([]);
    const save = { text: TEXT, clientMsgId: "m1:journal:0", journal: "uncategorized", journalDate: (asked[0].receipt as Row).date };
    const first = await cards(await chat(post(save)));
    const again = await cards(await chat(post(save)));
    expect(again).toEqual(first);
    const writes = s.rpcs.filter((r) => r.fn === "add_note");
    expect(writes).toHaveLength(1);
    expect(writes[0].args).toMatchObject({ p_kind: "uncategorized", p_body: "synthetic first line\nsecond line\n\n  third" });
    expect(first[0]).toMatchObject({ kind: "saved", label: "Uncategorized, Dec 26" });
  });

  it("refuses a destination that isn't a string", async () => {
    state.db = store(null).db;
    const res = await chat(post({ text: TEXT, clientMsgId: "m2", journal: 7 }));
    expect(res.status).toBe(400);
  });
});
