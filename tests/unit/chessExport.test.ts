// Chess's export (lib/chessExport.ts) from a recorded chess.com archive
// (tests/fixtures/chess/archive.json: real games, opponents and game ids renamed): each
// game's row, the header's ratings and totals, and the markdown and CSV it makes.

import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ApiGame } from "@/lib/chess";
import { chessExport, chessHeader, exportGameOf, fmtControl, movetext, ratingsOf, type ExportGame } from "@/lib/chessExport";
import { toCsv, toMarkdown } from "@/lib/exportTab";

const ME = "ChessM12326";
const archive = JSON.parse(readFileSync(new URL("../fixtures/chess/archive.json", import.meta.url), "utf8")) as { games: ApiGame[] };
const byId = (id: number, pgn = false) => exportGameOf(archive.games.find((g) => g.url.endsWith(`/${id}`))!, pgn, ME)!;
const all = (pgn = false) => archive.games.map((g) => exportGameOf(g, pgn, ME)).filter((g) => g !== null);

// Dates and times are the device's; pin the zone so the rows don't depend on the machine.
const tz = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "UTC";
});
afterAll(() => {
  if (tz === undefined) delete process.env.TZ;
  else process.env.TZ = tz;
});

describe("Chess export: a game from chess.com", () => {
  it("reads a win by checkmate as White, with the opening, accuracy and moves", () => {
    expect(byId(1003)).toEqual({
      url: "https://www.chess.com/game/live/1003", end: 1582892059, timeClass: "blitz", rules: "chess", control: "300", rated: true,
      color: "white", result: "win", how: "checkmated", rating: expect.any(Number), opp: "Opponent3", oppRating: expect.any(Number),
      eco: "C02", opening: "French Defense Advance Paulsen Attack 5...Nge7", accuracy: 43.6, moves: 28,
    });
  });

  it("takes how it ended from the loser's side, and a draw's from either", () => {
    expect(byId(1001)).toMatchObject({ color: "black", result: "loss", how: "timeout", moves: 26 });
    expect(byId(1007)).toMatchObject({ color: "black", result: "loss", how: "resigned", rated: false, control: "180+2", accuracy: 71.1 });
    expect(byId(1002)).toMatchObject({ result: "draw", how: "agreed" });
  });

  it("keeps an aborted game apart from draws", () => {
    expect(byId(1006)).toMatchObject({ result: "aborted", how: "", moves: 43 });
  });

  it("keeps daily games and variants, which the tab leaves out", () => {
    expect(byId(1004)).toMatchObject({ timeClass: "daily", control: "1/86400", moves: 6 });
    // Bughouse has no PGN: its moves come from the final position, and "Undefined" isn't an opening.
    expect(byId(1005)).toMatchObject({ rules: "bughouse", result: "win", how: "bughousepartnerlose", eco: "", opening: "", moves: null });
  });

  it("leaves out a game the owner isn't in", () => {
    const g = archive.games[0];
    expect(exportGameOf({ ...g, white: { ...g.white, username: "a" }, black: { ...g.black, username: "b" } }, false, ME)).toBeNull();
  });

  it("carries the moves, without clocks, only when asked", () => {
    expect(byId(1003)).not.toHaveProperty("pgn");
    const pgn = byId(1003, true).pgn!;
    expect(pgn.startsWith("1. e4 e6 2. d4 d5 3. e5")).toBe(true);
    expect(pgn.endsWith("27. Nh6+ Kf8 28. Rf7# 1-0")).toBe(true);
    expect(pgn).not.toContain("clk");
    expect(movetext('[Event "x"]\n\n1. e4 {[%clk 0:01:00]} 1... e5 {[%clk 0:01:00]} *')).toBe("1. e4 e5 *");
  });

  it("writes time controls the way chess.com shows them", () => {
    expect(["600", "180+2", "60", "30", "15+1", "1/86400", "1/259200"].map(fmtControl)).toEqual(["10 min", "3+2", "1 min", "30 sec", "15s+1", "1 day", "3 days"]);
  });
});

describe("Chess export: the header", () => {
  it("reads ratings in the tab's order, Daily last, leaving out a time control never played", () => {
    expect(ratingsOf({
      chess_daily: { last: { rating: 1200 } },
      chess_bullet: { last: { rating: 1900 }, best: { rating: 2000 } },
      chess_rapid: { last: { rating: 1782 }, best: { rating: 1850 } },
    })).toEqual([
      { label: "Rapid", rating: 1782, best: 1850 },
      { label: "Bullet", rating: 1900, best: 2000 },
      { label: "Daily", rating: 1200, best: null },
    ]);
  });

  it("gives ratings, totals and the days covered, then each time control by games played", () => {
    expect(chessHeader(all(), [{ label: "Rapid", rating: 1782, best: 1850 }, { label: "Blitz", rating: 1650, best: null }])).toBe([
      "Ratings now: Rapid 1782 (best 1850) · Blitz 1650",
      "7 games, 2020-01-18 to 2026-10-30: 2 wins, 3 losses, 1 draw, 1 aborted",
      "- Bullet: 2 games, 0 wins, 1 loss, 1 draw",
      "- Blitz: 2 games, 1 win, 1 loss, 0 draws",
      "- Daily: 1 game, 0 wins, 1 loss, 0 draws",
      "- Blitz (bughouse): 1 game, 1 win, 0 losses, 0 draws",
      "- Rapid: 1 game, 0 wins, 0 losses, 0 draws, 1 aborted",
    ].join("\n"));
    expect(chessHeader([], [])).toBe("No games.");
  });
});

describe("Chess export: rows, markdown and CSV", () => {
  const notes = { "https://www.chess.com/game/live/1003": "Saw the mate in two.\nShould have seen it earlier." };

  it("is newest first, with the note on its game", () => {
    const t = chessExport(all(), [], notes);
    expect(t.rows.map((r) => r.url.split("/").at(-1))).toEqual(["1007", "1006", "1005", "1004", "1003", "1002", "1001"]);
    expect(t.rows.find((r) => r.url.endsWith("/1003"))).toEqual({
      date: "2020-02-28", time: "12:14", cls: "Blitz", control: "5 min", color: "White", opp: "Opponent3",
      opp_rating: expect.any(String), rating: expect.any(String), result: "Win", how: "checkmate", rated: "yes",
      eco: "C02", opening: "French Defense Advance Paulsen Attack 5...Nge7", accuracy: "43.6", moves: "28",
      url: "https://www.chess.com/game/live/1003", note: notes["https://www.chess.com/game/live/1003"],
    });
  });

  it("dates a game by the app's 4 AM day", () => {
    const late = { ...byId(1003), end: Date.UTC(2026, 2, 5, 2, 30) / 1000 } as ExportGame;
    expect(chessExport([late], [], {}).rows[0]).toMatchObject({ date: "2026-03-04", time: "02:30" });
  });

  it("copies as the header, then each game as a heading with its link and note under it", () => {
    const g = byId(1003);
    const md = toMarkdown(chessExport([g, byId(1007)], [{ label: "Blitz", rating: 1650, best: null }], notes));
    expect(md).toBe([
      "# Chess, 2 entries",
      "",
      chessHeader([g, byId(1007)], [{ label: "Blitz", rating: 1650, best: null }]),
      "",
      `### 2026-10-30 02:06 · Blitz 3+2 · Black vs Opponent7 (${byId(1007).oppRating}) · Loss by resignation · ${byId(1007).rating} after · Unrated · B22 Alapin Sicilian Defense...4.d4 cxd4 5.cxd4 d5 · accuracy 71.1 · 18 moves`,
      "",
      "https://www.chess.com/game/live/1007",
      "",
      `### 2020-02-28 12:14 · Blitz 5 min · White vs Opponent3 (${g.oppRating}) · Win by checkmate · ${g.rating} after · C02 French Defense Advance Paulsen Attack 5...Nge7 · accuracy 43.6 · 28 moves`,
      "",
      "https://www.chess.com/game/live/1003",
      "",
      "Saw the mate in two.\nShould have seen it earlier.",
    ].join("\n"));
  });

  it("adds each game's moves under it, and a PGN column, only with PGN on", () => {
    const off = chessExport(all(), [], notes);
    expect(off.columns.map((c) => c.key)).not.toContain("pgn");
    expect(toMarkdown(off)).not.toContain("1. e4");
    const on = chessExport(all(true), [], notes, true);
    expect(on.columns.at(-1)).toEqual({ key: "pgn", label: "PGN" });
    expect(toMarkdown(on)).toContain(`Should have seen it earlier.\n\n${byId(1003, true).pgn}`);
  });

  it("downloads every column but leaves the header out of the CSV", () => {
    const csv = toCsv(chessExport(all(), [{ label: "Rapid", rating: 1782, best: null }], notes)).split("\n");
    expect(csv[0]).toBe("Date,Time,Time class,Control,Colour,Opponent,Opponent rating,My rating after,Result,How,Rated,ECO,Opening,Accuracy,Moves,Game,Note");
    expect(csv.join("\n")).not.toContain("Ratings now");
    expect(csv.join("\n")).toContain('"Saw the mate in two.\nShould have seen it earlier."');
  });
});
