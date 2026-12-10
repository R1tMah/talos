// The connector's chess tools (lib/connector/chess.ts) with chess.com and the database faked:
// which games recent_chess_games picks and how it shapes them, chess_game_moves, and
// write_chess_note's append and replace, its refusal of a game that isn't the owner's, and
// the write it makes through set_chess_note.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONNECTOR_TOOLS } from "@/lib/connector/registry";
import type { ConnectorDb, ConnectorTool, Receipt, ToolOutcome } from "@/lib/connector/types";
import { UNDO_TABLES } from "@/lib/connector/undo";
import { fakeDb } from "../helpers/fakeDb";

type Row = Record<string, unknown>;

/** 15:00 in New York, Wed Dec 9. */
const NOW = new Date("2026-12-09T20:00:00Z");
const at = (iso: string) => Date.parse(iso) / 1000;
const ME = "ChessM12326";

const PGN = '[Event "Live Chess"]\n[ECO "B20"]\n[ECOUrl "https://www.chess.com/openings/Sicilian-Defense"]\n\n' +
  "1. e4 {[%clk 0:09:58]} 1... c5 {[%clk 0:09:57]} 2. Nf3 {[%clk 0:09:50]} 2... d6 3. Bb5+ 1-0";

function game(id: number, end: string, o: { white?: string; black?: string; result?: "win" | "loss" | "draw"; time_class?: string } = {}) {
  const white = o.white ?? ME;
  const black = o.black ?? `opp${id}`;
  const meWhite = white === ME;
  const r = o.result ?? "win";
  const mine = r === "win" ? "win" : r === "draw" ? "agreed" : "resigned";
  const theirs = r === "win" ? "resigned" : r === "draw" ? "agreed" : "win";
  return {
    url: `https://www.chess.com/game/live/${id}`, end_time: at(end), time_class: o.time_class ?? "rapid", rated: true, rules: "chess",
    time_control: "600", pgn: PGN,
    white: { username: white, rating: meWhite ? 1500 : 1400 + id, result: meWhite ? mine : theirs },
    black: { username: black, rating: meWhite ? 1400 + id : 1500, result: meWhite ? theirs : mine },
  };
}

/** chess.com's monthly archives by "2026/12"; any month not given has no games. */
function chessCom(months: Record<string, unknown[]>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const month = url.replace(/^.*\/games\//, "");
    calls.push(month);
    return new Response(JSON.stringify({ games: months[month] ?? [] }), { status: 200 });
  }));
  return calls;
}

function db(notes: Row[] = [], timezone = "America/New_York", chess_username: string | null = ME) {
  const chess_notes = [...notes];
  let n = 0;
  const f = fakeDb({
    tables: { settings: [{ id: 1, timezone, chess_username }], chess_notes },
    rpc: {
      set_chess_note: (a) => {
        const row = chess_notes.find((r) => r.game_url === a.p_url);
        if (row && row.deleted_at == null && row.body === a.p_body) return { status: "saved", row, action_id: null };
        const next = row ?? { id: `note-${++n}`, game_url: a.p_url };
        Object.assign(next, { body: a.p_body, deleted_at: null });
        if (!row) chess_notes.push(next);
        return { status: "saved", row: { ...next }, action_id: `act-${n}` };
      },
    },
  });
  return { ...f, db: f.db as unknown as ConnectorDb, chess_notes };
}

let tools: Record<string, ConnectorTool>;
const run = (name: string, d: ConnectorDb, input: Row) => tools[name].run(d, input, { now: NOW });
/** An ok outcome's data. */
const data = (out: ToolOutcome) => (out.status === "ok" ? out.data : {}) as { timezone?: string; games: Row[] } & Row;

beforeEach(async () => {
  vi.resetModules(); // chessFetch caches archives per module
  const { chessTools } = await import("@/lib/connector/chess");
  tools = Object.fromEntries(chessTools.map((t) => [t.name, t]));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const SOURCE = "I don't like my knight here\nput this on that game";

describe("chess off (no chess.com username)", () => {
  it("every chess tool refuses, reading nothing from chess.com and writing nothing", async () => {
    const calls = chessCom({ "2026/12": [game(1, "2026-12-08T12:00:00Z")] });
    const d = db([], "America/New_York", null);
    for (const [name, input] of [["recent_chess_games", {}], ["chess_game_moves", { url: "https://www.chess.com/game/live/1" }],
      ["write_chess_note", { url: "https://www.chess.com/game/live/1", note: "x", mode: "append", source_text: "x" }]] as const) {
      expect((await run(name, d.db, input as Row)).status).toBe("refused");
    }
    expect(calls).toEqual([]);
    expect(d.chess_notes).toEqual([]);
  });
});

describe("recent_chess_games", () => {
  it("lists the owner's games from the last three months, newest first, 10 by default", async () => {
    const dec = Array.from({ length: 8 }, (_, i) => game(100 + i, `2026-12-0${i + 1}T12:00:00Z`));
    const calls = chessCom({
      "2026/12": [...dec, game(999, "2026-12-08T12:00:00Z", { white: "a", black: "b" })], // someone else's game
      "2026/11": [game(50, "2026-11-20T12:00:00Z"), game(51, "2026-11-28T12:00:00Z")],
      "2026/10": [game(40, "2026-10-15T12:00:00Z")],
    });
    const out = await run("recent_chess_games", db().db, {});
    expect(calls.sort()).toEqual(["2026/10", "2026/11", "2026/12"]);
    const games = data(out).games;
    expect(games.map((g) => g.url)).toEqual([...dec.map((g) => g.url).reverse(), "https://www.chess.com/game/live/51", "https://www.chess.com/game/live/50"]);
  });

  it("honours limit, up to 30", async () => {
    chessCom({ "2026/12": Array.from({ length: 40 }, (_, i) => game(i, new Date(at("2026-12-01T00:00:00Z") * 1000 + i * 3_600_000).toISOString())) });
    const list = async (limit: unknown) => data(await run("recent_chess_games", db().db, { limit })).games;
    expect((await list(3)).map((g) => g.url)).toEqual([39, 38, 37].map((i) => `https://www.chess.com/game/live/${i}`));
    expect(await list(100)).toHaveLength(30);
  });

  it("shapes a game from the owner's side, in their timezone, with whether it has a note", async () => {
    chessCom({ "2026/12": [game(1, "2026-12-09T19:48:00Z", { white: "Foo", black: ME, result: "loss" }), game(2, "2026-12-09T17:00:00Z")] });
    const d = db([{ id: "n1", game_url: "https://www.chess.com/game/live/2", body: "old", deleted_at: null }]);
    const out = data(await run("recent_chess_games", d.db, {}));
    expect(out.timezone).toBe("America/New_York");
    expect(out.games[0]).toEqual({
      url: "https://www.chess.com/game/live/1", ended: "Wed, Dec 9, 2:48 PM", ago: "12 min ago", color: "black",
      opponent: "Foo", opponent_rating: 1401, my_rating: 1500, result: "loss", how: "resignation", time_control: "rapid 10 min",
      rated: true, opening: "Sicilian Defense", moves: 3, has_note: false,
    });
    expect(out.games[1]).toMatchObject({ ago: "3 h ago", has_note: true });

    const tokyo = data(await run("recent_chess_games", db([], "Asia/Tokyo").db, {}));
    expect(tokyo.games[0].ended).toBe("Thu, Dec 10, 4:48 AM");
  });

  it("a cleared note doesn't count", async () => {
    chessCom({ "2026/12": [game(2, "2026-12-09T17:00:00Z")] });
    const d = db([{ id: "n1", game_url: "https://www.chess.com/game/live/2", body: "old", deleted_at: "2026-12-01T00:00:00Z" }]);
    const out = data(await run("recent_chess_games", d.db, {}));
    expect(out.games[0].has_note).toBe(false);
  });
});

describe("chess_game_moves", () => {
  it("gives the moves numbered, without clocks, and the note on the game", async () => {
    chessCom({ "2026/12": [game(7, "2026-12-09T19:00:00Z")] });
    const d = db([{ id: "n1", game_url: "https://www.chess.com/game/live/7", body: "earlier thoughts", deleted_at: null }]);
    const out = data(await run("chess_game_moves", d.db, { url: "https://www.chess.com/game/live/7" }));
    expect(out).toMatchObject({ moves: "1. e4 c5 2. Nf3 d6 3. Bb5+ 1-0", note: "earlier thoughts", opponent: "opp7" });
  });
});

describe("write_chess_note", () => {
  const URL = "https://www.chess.com/game/live/7";
  beforeEach(() => {
    chessCom({ "2026/12": [game(7, "2026-12-09T19:00:00Z")], "2026/10": [game(3, "2026-10-02T19:00:00Z")] });
  });

  it("adds a note to a game without one, through set_chess_note with the connector's tool name", async () => {
    const d = db();
    const out = await run("write_chess_note", d.db, { url: URL, text: "  What I noticed:\n- Move 3: knight  \n", source_text: SOURCE });
    expect(out.status).toBe("saved");
    expect(d.writes()).toEqual([{ fn: "set_chess_note", args: { p_url: URL, p_body: "What I noticed:\n- Move 3: knight", p_tool: "mcp:write_chess_note" } }]);
    const r = (out as { receipt: Receipt }).receipt;
    expect(r).toMatchObject({ table: "chess_notes", action_id: "act-1", mode: "append", note: "What I noticed:\n- Move 3: knight" });
    expect(r.summary).toBe("Added a note on the win as White vs opp7 (1407), Wed, Dec 9, 2:00 PM.");
  });

  it("append keeps the note there and adds below it after a blank line", async () => {
    const d = db([{ id: "n1", game_url: URL, body: "Played fast.\n\n", deleted_at: null }]);
    const out = await run("write_chess_note", d.db, { url: URL, text: "To study:\n- Sicilian", source_text: SOURCE });
    expect((out as { receipt: Receipt }).receipt.note).toBe("Played fast.\n\nTo study:\n- Sicilian");
    expect((out as { receipt: Receipt }).receipt.summary).toMatch(/^Added to the note/);
  });

  it("replace overwrites it", async () => {
    const d = db([{ id: "n1", game_url: URL, body: "Played fast.", deleted_at: null }]);
    const out = await run("write_chess_note", d.db, { url: URL, text: "Rewritten.", mode: "replace", source_text: SOURCE });
    expect((out as { receipt: Receipt }).receipt).toMatchObject({ note: "Rewritten.", row_id: "n1", mode: "replace" });
    expect((out as { receipt: Receipt }).receipt.summary).toMatch(/^Replaced the note/);
  });

  it("append onto a cleared note starts fresh", async () => {
    const d = db([{ id: "n1", game_url: URL, body: "gone", deleted_at: "2026-12-01T00:00:00Z" }]);
    const out = await run("write_chess_note", d.db, { url: URL, text: "New.", source_text: SOURCE });
    expect((out as { receipt: Receipt }).receipt.note).toBe("New.");
  });

  it("matches the game by its id, and saves under chess.com's own URL", async () => {
    const d = db();
    const out = await run("write_chess_note", d.db, { url: "chess.com/game/live/7?move=12", text: "x", source_text: SOURCE });
    expect(out.status).toBe("saved");
    expect(d.writes()[0].args.p_url).toBe(URL);
  });

  it("refuses a game that isn't one of the owner's recent games, writing nothing", async () => {
    const d = db();
    for (const url of ["https://www.chess.com/game/live/8", "https://www.chess.com/game/live/70", "https://lichess.org/abc", ""]) {
      const out = await run("write_chess_note", d.db, { url, text: "x", source_text: SOURCE });
      expect(out.status, url).toBe("refused");
    }
    expect(d.writes()).toEqual([]);
    const old = await run("write_chess_note", d.db, { url: "https://www.chess.com/game/live/3", text: "x", source_text: SOURCE });
    expect(old.status).toBe("saved"); // two months back is still recent
  });

  it("refuses a bad mode, blank text and a missing source_text", async () => {
    const d = db();
    expect((await run("write_chess_note", d.db, { url: URL, text: "x", mode: "overwrite", source_text: SOURCE })).status).toBe("refused");
    expect((await run("write_chess_note", d.db, { url: URL, text: " \n ", source_text: SOURCE })).status).toBe("refused");
    expect((await run("write_chess_note", d.db, { url: URL, text: "x" })).status).toBe("refused");
    expect(d.writes()).toEqual([]);
  });

  it("replacing with the same text writes nothing", async () => {
    const d = db([{ id: "n1", game_url: URL, body: "Same.", deleted_at: null }]);
    const out = await run("write_chess_note", d.db, { url: URL, text: "Same.", mode: "replace", source_text: SOURCE });
    expect(out).toMatchObject({ status: "refused", code: "no_change" });
    expect(d.writes()).toEqual([]);
  });
});

describe("registration", () => {
  it("serves the chess tools, and undo_last can revert a note", () => {
    const names = CONNECTOR_TOOLS.map((t) => t.name);
    for (const n of ["recent_chess_games", "chess_game_moves", "write_chess_note"]) expect(names).toContain(n);
    expect(CONNECTOR_TOOLS.find((t) => t.name === "recent_chess_games")!.annotations.readOnlyHint).toBe(true);
    expect(CONNECTOR_TOOLS.find((t) => t.name === "write_chess_note")!.annotations.readOnlyHint).toBe(false);
    expect(UNDO_TABLES).toContain("chess_notes");
  });
});
