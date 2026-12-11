// /api/chess/export with the session and chess.com faked: the month list, one month's
// games, a month that can't be read, and the archive cache it shares with /api/chess.

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The signed-in user's settings row holds their chess.com username (null: chess is off).
const who = vi.hoisted(() => ({ username: "ChessM12326" as string | null }));
vi.mock("@/lib/agent/server", () => ({
  sessionUser: async () => ({
    userId: "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b",
    db: { from: () => { const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { chess_username: who.username }, error: null }) }; return q; } },
  }),
}));

const archive = JSON.parse(readFileSync(new URL("../fixtures/chess/archive.json", import.meta.url), "utf8"));

/** chess.com by URL: "stats", "archives", "2026/11" and so on; a number is that HTTP status. */
function fakeChessCom(answers: Record<string, unknown>) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    expect(new Headers(init?.headers).get("User-Agent")).toBe("TALOS personal tracker");
    const key = url.replace(/^.*\/player\/[^/]+\/(games\/)?/, "");
    calls.push(key);
    const a = answers[key];
    if (typeof a === "number") return new Response("{}", { status: a });
    return new Response(JSON.stringify(a ?? { games: [] }), { status: 200 });
  }));
  return calls;
}

async function get(route: "export" | "tab", query = "") {
  const { GET } = await import(route === "export" ? "@/app/api/chess/export/route" : "@/app/api/chess/route");
  return GET(new Request(`http://localhost/api/chess${route === "export" ? "/export" : ""}${query}`));
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-25T15:00:00Z"));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("/api/chess/export", () => {
  it("lists every month with an archive, newest first, with the ratings now", async () => {
    const base = "https://api.chess.com/pub/player/chessm12326/games";
    fakeChessCom({
      stats: { chess_rapid: { last: { rating: 1782 }, best: { rating: 1850 } }, chess_bullet: { last: { rating: 1900 } } },
      archives: { archives: [`${base}/2020/01`, `${base}/2025/12`, `${base}/2026/11`] },
    });
    expect(await (await get("export")).json()).toEqual({
      ratings: [{ label: "Rapid", rating: 1782, best: 1850 }, { label: "Bullet", rating: 1900, best: null }],
      months: ["2026/11", "2025/12", "2020/01"],
    });
  });

  it("gives a month's games, each game's moves only with pgn=1", async () => {
    const calls = fakeChessCom({ "2020/02": archive });
    const body = await (await get("export", "?month=2020/02")).json();
    expect(calls).toEqual(["2020/02"]);
    expect(body.games).toHaveLength(archive.games.length);
    expect(body.games[0]).not.toHaveProperty("pgn");
    const withPgn = await (await get("export", "?month=2020/02&pgn=1")).json();
    expect(withPgn.games[0].pgn).toMatch(/^1\. /);
    expect(calls).toEqual(["2020/02"]); // a finished month came from the cache
  });

  it("fails a month it can't read (after one retry) rather than give it as empty, and a 404 month is empty", async () => {
    const calls = fakeChessCom({ "2024/03": 503, "2024/04": 404 });
    expect((await get("export", "?month=2024/03")).status).toBe(502);
    expect(calls).toEqual(["2024/03", "2024/03"]);
    expect(await (await get("export", "?month=2024/04")).json()).toEqual({ games: [] });
  });

  it("refuses a month that isn't one", async () => {
    const calls = fakeChessCom({});
    for (const q of ["?month=2024/13", "?month=../stats", "?month=2024-03"]) expect((await get("export", q)).status).toBe(400);
    expect(calls).toEqual([]);
  });

  it("fails when the month list can't be read", async () => {
    fakeChessCom({ archives: 500 });
    expect((await get("export")).status).toBe(502);
  });

  it("shares archives with the tab's route", async () => {
    const calls = fakeChessCom({ stats: {} });
    await get("tab", "?months=3"); // 2026/09 to 2026/11
    calls.length = 0;
    await get("export", "?month=2026/09");
    expect(calls).toEqual([]);
  });
});
