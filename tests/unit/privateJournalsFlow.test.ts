// Private journals end to end on an in-memory database that refuses readable journal text once
// the mode is on (as the real guard does): turning it on, encrypting what's there, reading on
// this device, a second device locked until it unlocks, server writes (connector, Chat, end of
// day) sealed, Undo, exports, and accounts with it off behaving as before.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakePrivateDb, type FakePrivateDb } from "../helpers/fakePrivateDb";

type Cred = { id: string; secret: Uint8Array<ArrayBuffer> };
const state = vi.hoisted(() => ({
  db: null as unknown as FakePrivateDb,
  device: "A",
  stores: {} as Record<string, Map<string, unknown>>,
  authenticators: {} as Record<string, Cred[]>,
  prfAnswer: "ok" as "ok" | "unsupported" | "cancelled",
}));

vi.mock("@/utils/supabase/client", () => ({ createClient: () => state.db.client }));
vi.mock("@/lib/undo", () => ({ announceWrite: () => {}, useDataChanged: () => {}, dataChanged: () => {} }));
vi.mock("@/lib/privateJournals/keyStore", () => {
  const store = () => (state.stores[state.device] ??= new Map());
  return {
    keyStore: {
      get: async (u: string) => store().get(u) ?? null,
      put: async (u: string, k: unknown) => void store().set(u, k),
      clear: async () => void store().clear(),
    },
  };
});

async function prfOf(secret: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>) {
  const k = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, salt));
}
// A fake platform authenticator per device: its passkeys answer PRF as HMAC(secret, salt).
vi.mock("@/lib/privateJournals/createPrfPasskey", () => ({
  createPrfPasskey: async (_account: unknown, salt: Uint8Array<ArrayBuffer>) => {
    if (state.prfAnswer !== "ok") return state.prfAnswer;
    const cred = { id: `cred-${state.device}-${Math.random().toString(36).slice(2, 8)}`, secret: crypto.getRandomValues(new Uint8Array(32)) };
    (state.authenticators[state.device] ??= []).push(cred);
    return { credentialId: cred.id, prf: await prfOf(cred.secret, salt) };
  },
}));
vi.mock("@/lib/privateJournals/getPrf", async () => {
  const { b64 } = await import("@/lib/privateJournals/b64");
  return {
    getPrf: async (passkeys: { credentialId: string; prfSalt: string }[]) => {
      for (const c of state.authenticators[state.device] ?? []) {
        const p = passkeys.find((x) => x.credentialId === c.id);
        if (p) return { credentialId: c.id, prf: await prfOf(c.secret, b64.decode(p.prfSalt)) };
      }
      return null;
    },
  };
});

const { notesApi } = await import("@/lib/notesData");
const { seasonsApi, loadSeasons } = await import("@/lib/seasonsData");
const { loadJournalEntries } = await import("@/lib/loadJournalEntries");
const { privateKeyring } = await import("@/lib/privateJournals/privateKeyring");
const { privateJournalsController: pj } = await import("@/lib/privateJournals/privateJournalsController");
const { encryptExisting } = await import("@/lib/privateJournals/encryptExisting");
const { finishTurningOn } = await import("@/lib/privateJournals/finishTurningOn");
const { historyErased } = await import("@/lib/historyErased");
const { addJournalEntryTool } = await import("@/lib/connector/journal");
const { TOOLS } = await import("@/lib/agent/tools");
const { longterm } = await import("@/lib/exports/longterm");
const { personal } = await import("@/lib/exports/personal");
const { importJournalEntries } = await import("@/lib/importJournalEntries");

const NOW = new Date("2026-12-26T17:00:00Z");
const ENV = "talos-private:v1:";
const db = () => state.db.client as never;
const journal = () => loadJournalEntries("personal", undefined, false, true, new AbortController().signal);
const texts = () => JSON.stringify([state.db.tables.notes, state.db.tables.seasons, state.db.tables.season_notes]);
const onDevice = async (d: string) => {
  state.device = d;
  await privateKeyring.reload();
};

/** An account with entries, a season and an update, all written before the mode existed. */
async function seed() {
  await notesApi.captureJournalEntry("10000000-0000-4000-8000-000000000001", "personal", "2026-12-20", "Rough day, called mom.", "Sunday", null, null);
  await notesApi.add("uncategorized", "2026-12-21", "No title on this one.");
  await notesApi.add("content", "2026-12-21", "A content idea stays readable.");
  const s = await seasonsApi.add("Winter", "Run three times a week.", "2026-12-01", null);
  await seasonsApi.addNote((s as { id: string }).id, "2026-12-22", "Two runs so far.");
}

beforeEach(async () => {
  // The owner: Save EOD is theirs alone for now.
  state.db = fakePrivateDb("u1", { owner: true });
  state.device = "A";
  state.stores = {};
  state.authenticators = {};
  state.prfAnswer = "ok";
  await privateKeyring.forget();
});

describe("private journals: off", () => {
  it("saves and reads exactly as before, with no key or locked marker anywhere", async () => {
    await seed();
    const out = await TOOLS.add_note.commit({ kind: "personal", date: "2026-12-26", body: "server write" }, db());
    expect(out.status).toBe("saved");
    expect(texts()).not.toContain(ENV);
    const capture = state.db.rpcs.find((r) => r.fn === "capture_journal_entry")!;
    expect(capture.args).toMatchObject({ p_body: "Rough day, called mom.", p_title: "Sunday" });
    expect(state.db.tables.seasons[0].plan).toBe("Run three times a week.");
    const rows = await journal();
    expect(rows.map((r) => r.body).sort()).toEqual(["No title on this one.", "Rough day, called mom.", "server write"]);
    expect(rows.every((r) => !("locked" in r))).toBe(true);
    expect((await loadSeasons())![0]).not.toHaveProperty("planLocked");
  });
});

describe("private journals: on", () => {
  it("a device that gives no PRF result is unsupported and leaves nothing behind", async () => {
    state.prfAnswer = "unsupported";
    expect(await pj.turnOn()).toEqual({ cancelled: true });
    expect(pj.isUnsupported()).toBe(true);
    expect(state.db.tables.private_journal_keys).toEqual([]);
    expect(state.db.rpcs.some((r) => r.fn === "turn_on_private_journals")).toBe(false);
  });

  it("turning it on encrypts what's there, and this device reads it as written", async () => {
    await seed();
    const on = await pj.turnOn();
    expect(on).toHaveProperty("recoveryKey");
    const { keys } = await privateKeyring.get();
    const changed = await encryptExisting(db(), keys!);
    expect(changed).toBe(4); // two entries, a plan, an update; the content idea stays
    const notes = state.db.tables.notes;
    expect(notes.find((n) => n.kind === "personal")).toMatchObject({ body: expect.stringMatching(/^talos-private:v1:sym:/), title: expect.stringMatching(/^talos-private:v1:sym:/) });
    expect(notes.find((n) => n.kind === "uncategorized")!.title).toBeNull();
    expect(notes.find((n) => n.kind === "content")!.body).toBe("A content idea stays readable.");
    expect(state.db.tables.seasons[0].plan).toMatch(/^talos-private:v1:sym:/);
    expect(state.db.tables.season_notes[0].body).toMatch(/^talos-private:v1:sym:/);
    expect(texts()).not.toMatch(/mom|Run three|Two runs|No title/);
    expect(state.db.tables.private_journal_keys[0].encrypted_at).not.toBeNull();
    // Each re-save is an ordinary logged action.
    expect(state.db.tables.actions.filter((a) => String((a.after as { body?: string; plan?: string }).body ?? (a.after as { plan?: string }).plan).startsWith(ENV))).toHaveLength(4);

    const rows = await journal();
    expect(rows.map((r) => [r.title, r.body]).sort()).toEqual([[null, "No title on this one."], ["Sunday", "Rough day, called mom."]]);
    const [season] = (await loadSeasons())!;
    expect(season).toMatchObject({ name: "Winter", plan: "Run three times a week.", notes: [{ body: "Two runs so far." }] });
    expect(await encryptExisting(db(), keys!)).toBe(0); // resumable: a second run finds nothing left
  });

  it("an interrupted encryption picks up where it stopped and loses nothing", async () => {
    await seed();
    await pj.turnOn();
    const { keys } = await privateKeyring.get();
    const real = state.db.client as { rpc: (fn: string, a: unknown) => Promise<unknown> };
    const rpc = real.rpc;
    let n = 0;
    real.rpc = async (fn, a) => (fn === "update_season" && n++ === 0 ? { data: null, error: { message: "network" } } : rpc(fn, a));
    await expect(encryptExisting(db(), keys!, undefined, 1)).rejects.toThrow();
    expect(state.db.tables.private_journal_keys[0].encrypted_at).toBeNull();
    real.rpc = rpc;
    expect(await encryptExisting(db(), keys!)).toBeGreaterThan(0);
    expect(texts()).not.toMatch(/mom|Run three|Two runs|No title/);
    expect((await loadSeasons())![0].plan).toBe("Run three times a week.");
    expect((await journal()).map((r) => r.body).sort()).toEqual(["No title on this one.", "Rough day, called mom."]);
  });

  it("connector, Chat and end-of-day journal writes are sealed, and read normally on the device", async () => {
    await pj.turnOn();
    const connector = await addJournalEntryTool.run(db(), { journal: "personal", text: "felt calm today", source_text: "personal journal: felt calm today" }, { now: NOW });
    expect(connector.status).toBe("saved");
    expect(JSON.stringify(connector)).not.toContain(ENV);
    await TOOLS.add_note.commit({ kind: "journal", date: "2026-12-26", body: "shipped the parser" }, db());
    const eod = await TOOLS.save_eod.commit({ date: "2026-12-26", notes: [{ kind: "personal", body: "long walk" }, { kind: "content", body: "video idea" }] }, db());
    expect(eod).toMatchObject({ status: "saved", label: "Personal journal: Private journal entry" });
    expect(JSON.stringify(eod)).not.toContain(ENV);
    const stored = state.db.tables.notes;
    expect(stored.filter((n) => n.kind !== "content").every((n) => String(n.body).startsWith(`${ENV}sealed:`))).toBe(true);
    expect(stored.find((n) => n.kind === "content")!.body).toBe("video idea");
    const rows = await loadJournalEntries("personal", undefined, true, true, new AbortController().signal);
    expect(rows.map((r) => r.body).sort()).toEqual(["felt calm today", "long walk", "shipped the parser", "video idea"]);
  });

  it("a second device sees entries locked until it unlocks with the recovery key, then a passkey of its own", async () => {
    await seed();
    const { recoveryKey } = (await pj.turnOn()) as { recoveryKey: string };
    await encryptExisting(db(), (await privateKeyring.get()).keys!);
    await TOOLS.add_note.commit({ kind: "personal", date: "2026-12-26", body: "sealed by the server" }, db());

    await onDevice("B");
    const locked = await journal();
    expect(locked).toHaveLength(3);
    expect(locked.every((r) => r.locked === true && r.body === "" && r.title === null)).toBe(true);
    const [season] = (await loadSeasons())!;
    expect(season).toMatchObject({ name: "Winter", plan: "", planLocked: true, notes: [{ body: "", locked: true }] });
    expect(JSON.stringify([locked, season])).not.toContain(ENV);

    // Locked: nothing is sent, and a rename can't wipe the plan it couldn't read.
    const before = state.db.rpcs.length;
    expect(await notesApi.captureJournalEntry("10000000-0000-4000-8000-000000000009", "personal", "2026-12-26", "new", "", null, null)).toEqual({ status: "failed" });
    expect(await seasonsApi.update(String(season.id), "Winter 2", season.plan)).toEqual({ status: "failed" });
    expect(state.db.rpcs.length).toBe(before);
    await expect(longterm.load({})).rejects.toThrow(/Unlock/);
    await expect(personal.load({})).rejects.toThrow(/Unlock/);
    await expect(pj.showRecoveryKey()).rejects.toThrow();

    expect(await pj.unlock()).toBe(false); // no passkey on this device
    expect(await pj.unlockWithRecoveryKey("AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA")).toBe(false);
    expect(await pj.unlockWithRecoveryKey(recoveryKey.toLowerCase())).toBe(true);
    expect((await journal()).map((r) => r.body).sort()).toEqual(["No title on this one.", "Rough day, called mom.", "sealed by the server"]);
    expect(await pj.showRecoveryKey()).toBe(recoveryKey);
    expect((await personal.load({})).table.rows.map((r) => r.text)).toContain("Rough day, called mom.");

    expect(await pj.addPasskey()).toBe(true);
    expect(state.db.tables.private_journal_passkeys).toHaveLength(2);
    await privateKeyring.forget(); // sign out
    expect((await journal()).every((r) => r.locked)).toBe(true);
    expect(await pj.unlock()).toBe(true);
    expect((await loadSeasons())![0].plan).toBe("Run three times a week.");

    // The first device stayed unlocked the whole time.
    await onDevice("A");
    expect((await journal()).some((r) => r.locked)).toBe(false);
  });

  it("Undo of an encrypted edit restores the previous encrypted text; Undo back to readable text is refused", async () => {
    await seed();
    await pj.turnOn();
    await encryptExisting(db(), (await privateKeyring.get()).keys!);
    const id = "10000000-0000-4000-8000-000000000001";
    const row = () => state.db.tables.notes.find((n) => n.id === id)!;
    const previous = row().body;
    await notesApi.updateJournalEntry(id, "Rough day, called mom. Better now.", "Sunday", "2026-12-20", "personal", null, null);
    const edit = state.db.tables.actions.at(-1)!;
    expect(row().body).not.toBe(previous);
    const rpc = (state.db.client as { rpc: (f: string, a: unknown) => Promise<{ data: unknown; error: unknown }> }).rpc;
    expect(await rpc("undo_action", { p_action_id: edit.id })).toMatchObject({ data: { status: "done" } });
    expect(row().body).toBe(previous);
    expect((await journal()).find((r) => r.id === id)!.body).toBe("Rough day, called mom.");

    const resave = state.db.tables.actions.find((a) => a.row_id === id && (a.before as { body?: string } | null)?.body === "Rough day, called mom.")!;
    const undo = await rpc("undo_action", { p_action_id: resave.id });
    expect(undo.error).toBeTruthy();
    expect(row().body).toBe(previous);
  });

  it("imports are encrypted, and repeats are still skipped", async () => {
    await seed();
    await pj.turnOn();
    await encryptExisting(db(), (await privateKeyring.get()).keys!);
    state.db.client = Object.assign(state.db.client as object, {
      rpc: ((rpc) => async (fn: string, a: Record<string, unknown>) => {
        if (fn !== "import_journal_entries") return rpc(fn, a);
        const entries = a.p_entries as { date: string; title: string | null; body: string }[];
        for (const e of entries) await rpc("add_note", { p_kind: a.p_kind, p_date: e.date, p_body: e.body, p_title: e.title });
        return { data: { status: "saved", inserted: entries.length, skipped: 0, action_ids: [] }, error: null };
      })((state.db.client as { rpc: (fn: string, a: unknown) => Promise<unknown> }).rpc),
    });
    const out = await importJournalEntries({ kind: "personal", journalId: null }, [
      { date: "2026-12-20", title: "Sunday", body: "Rough day, called mom.", created_at: null },
      { date: "2026-12-23", title: null, body: "From the archive.", created_at: null },
      { date: "2026-12-23", title: null, body: "From the archive.", created_at: null },
    ]);
    expect(out).toMatchObject({ status: "saved", inserted: 1, skipped: 2 });
    expect(texts()).not.toContain("From the archive.");
    expect((await journal()).map((r) => r.body)).toContain("From the archive.");
  });
});

describe("private journals: forgetting the readable history", () => {
  const rpcNames = () => state.db.rpcs.map((r) => r.fn);
  const history = () => JSON.stringify(state.db.tables.actions);
  const readable = /mom|Run three|Two runs|No title|Deleted before/;

  /** seed(), plus an entry deleted before the mode was turned on. */
  async function seedWithDeleted() {
    await seed();
    await notesApi.add("personal", "2026-12-19", "Deleted before turning it on.");
    const gone = state.db.tables.notes.find((n) => n.body === "Deleted before turning it on.")!;
    await (state.db.client as { rpc: (f: string, a: unknown) => Promise<unknown> }).rpc("delete_note", { p_id: gone.id });
  }

  it("runs right after encryption finishes: deleted entries sealed, readable Undo history erased", async () => {
    await seedWithDeleted();
    await pj.turnOn();
    const { keys, record } = await privateKeyring.get();
    const done = await finishTurningOn(db(), keys!, record!);

    expect(rpcNames().indexOf("finish_private_journal_encryption")).toBeLessThan(rpcNames().indexOf("forget_private_journal_history"));
    expect(rpcNames()).toContain("seal_deleted_private_text");
    expect(done.encryptedAt).toBeTruthy();
    expect(done.historyForgottenAt).toBeTruthy();
    expect(state.db.tables.private_journal_keys[0].history_forgotten_at).toBeTruthy();
    expect(texts()).not.toMatch(readable);
    expect(history()).not.toMatch(readable);
    expect(history()).toContain("A content idea stays readable.");
    // Still reads as written on this device.
    expect((await journal()).map((r) => r.body).sort()).toEqual(["No title on this one.", "Rough day, called mom."]);

    // Done means done: a later visit sends nothing.
    const before = state.db.rpcs.length;
    expect(await finishTurningOn(db(), keys!, done)).toEqual(done);
    expect(state.db.rpcs.length).toBe(before);
  });

  it("an account encrypted before this existed gets it on its next unlocked visit, without re-encrypting", async () => {
    await seedWithDeleted();
    await pj.turnOn();
    await encryptExisting(db(), (await privateKeyring.get()).keys!);
    expect(history()).toMatch(readable);

    await privateKeyring.reload(); // the next visit reads the key row again
    const { keys, record } = await privateKeyring.get();
    expect(record).toMatchObject({ encryptedAt: expect.any(String), historyForgottenAt: null });
    const from = state.db.rpcs.length;
    await finishTurningOn(db(), keys!, record!);
    const sent = state.db.rpcs.slice(from).map((r) => r.fn);
    expect(sent).not.toContain("finish_private_journal_encryption");
    expect(sent).not.toContain("set_note_body");
    expect(sent.at(-1)).toBe("forget_private_journal_history");
    expect(history()).not.toMatch(readable);
    expect(texts()).not.toMatch(readable);
  });

  it("a failed forget throws and leaves it to the next visit", async () => {
    await seed();
    await pj.turnOn();
    const { keys, record } = await privateKeyring.get();
    const real = state.db.client as { rpc: (fn: string, a: unknown) => Promise<unknown> };
    const rpc = real.rpc;
    real.rpc = async (fn, a) => (fn === "forget_private_journal_history" ? { data: null, error: { message: "network" } } : rpc(fn, a));
    await expect(finishTurningOn(db(), keys!, record!)).rejects.toThrow();
    expect(state.db.tables.private_journal_keys[0].history_forgotten_at).toBeNull();
    real.rpc = rpc;
    await privateKeyring.reload();
    const again = await privateKeyring.get();
    expect((await finishTurningOn(db(), again.keys!, again.record!)).historyForgottenAt).toBeTruthy();
  });

  it("Undo of an erased write is refused, and the entry stays as it is", async () => {
    await seed();
    await pj.turnOn();
    const { keys, record } = await privateKeyring.get();
    await finishTurningOn(db(), keys!, record!);
    const id = "10000000-0000-4000-8000-000000000001";
    const body = state.db.tables.notes.find((n) => n.id === id)!.body;
    const resave = state.db.tables.actions.find((a) => a.row_id === id && (a.after as { private_erased?: boolean }).private_erased)!;
    const rpc = (state.db.client as { rpc: (f: string, a: unknown) => Promise<{ data: unknown; error: unknown }> }).rpc;
    const out = await rpc("undo_action", { p_action_id: resave.id });
    expect(out.data).toMatchObject({ status: "conflict" });
    expect(historyErased((out.data as { action: unknown }).action as never)).toBe(true);
    expect(state.db.tables.notes.find((n) => n.id === id)!.body).toBe(body);
  });
});
