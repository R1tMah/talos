// Chess's export: chess.com games (lib/chessExportData.ts picks which), one row each, newest
// first, with the owner's note on it. /api/chess/export trims chess.com's games with
// exportGameOf (server); lib/chessExportData.ts loads them month by month and builds the
// export with chessExport (client).

import { CHESS_USERNAME, outcomeOf, type ApiGame } from "./chess";
import { fmtNum, logicalToday, toHM } from "./date";
import type { TabExport } from "./exportTab";

export type ExportResult = "win" | "loss" | "draw" | "aborted";

/** One game the owner played, any time control or variant, from their side. */
export interface ExportGame {
  url: string;
  end: number; // unix seconds
  timeClass: string;
  rules: string;
  /** chess.com's time_control: "600", "180+2", "1/86400". */
  control: string;
  rated: boolean;
  color: "white" | "black";
  result: ExportResult;
  /** How it ended, from the loser's side (or the draw's): "resigned", "timeout", "agreed". Empty for an aborted game. */
  how: string;
  rating: number;
  opp: string;
  oppRating: number;
  eco: string;
  opening: string;
  accuracy: number | null;
  /** Moves played (the last move's number), from the final position. */
  moves: number | null;
  /** The moves without clocks, when asked for. */
  pgn?: string;
}

/** A current rating line for the header, from chess.com's /stats. */
export interface RatingLine {
  label: string;
  rating: number;
  best: number | null;
}

const RATED_CLASSES = [["rapid", "Rapid"], ["blitz", "Blitz"], ["bullet", "Bullet"], ["daily", "Daily"]] as const;

/** Ratings now, per time control the owner has one in, in the tab's order with Daily last. */
export function ratingsOf(stats: Partial<Record<string, { last?: { rating: number }; best?: { rating: number } }>>): RatingLine[] {
  return RATED_CLASSES.flatMap(([key, label]) => {
    const s = stats[`chess_${key}`];
    return s?.last ? [{ label, rating: s.last.rating, best: s.best?.rating ?? null }] : [];
  });
}

/** The moves of a PGN without its headers, clock comments or black's repeated move numbers. */
export function movetext(pgn: string): string {
  const body = pgn.includes("\n\n") ? pgn.slice(pgn.indexOf("\n\n") + 2) : pgn.replace(/^\[.*\]$/gm, "");
  return body.replace(/\{[^}]*\}/g, "").replace(/\d+\.\.\.\s*/g, "").replace(/\s+/g, " ").trim();
}

/**
 * Moves played: the last move number in the PGN, or else from the final position's side
 * to move and full-move number (older games' FENs leave those out).
 */
function movesOf(moves: string, fen: string | undefined): number | null {
  const numbers = [...moves.matchAll(/(\d+)\./g)].map((m) => Number(m[1]));
  if (numbers.length) return Math.max(...numbers);
  const [, side, , , , full] = fen?.split(" ") ?? [];
  const n = Number(full);
  if (!Number.isInteger(n) || n < 1) return null;
  return side === "b" ? n : n - 1;
}

/** "Sicilian Defense Closed 2...Nc6" from chess.com's opening URL; nothing for its "Undefined". */
function openingOf(url: string | undefined) {
  const name = url?.match(/\/openings\/([^?#]+)/)?.[1].replace(/-/g, " ") ?? "";
  return name === "Undefined" ? "" : name;
}

/** A game the owner played, in any time control or variant, or null (someone else's). */
export function exportGameOf(g: ApiGame & { eco?: string }, withPgn: boolean, username = CHESS_USERNAME): ExportGame | null {
  const u = username.toLowerCase();
  const color = g.white?.username?.toLowerCase() === u ? "white" : g.black?.username?.toLowerCase() === u ? "black" : null;
  if (!color) return null;
  const me = g[color];
  const them = g[color === "white" ? "black" : "white"];
  const aborted = me.result === "aborted" && them.result === "aborted";
  const outcome = outcomeOf(me.result, them.result);
  const pgn = g.pgn ?? "";
  const moves = movetext(pgn);
  const acc = g.accuracies?.[color];
  return {
    url: g.url, end: g.end_time, timeClass: g.time_class, rules: g.rules, control: g.time_control ?? "", rated: g.rated, color,
    result: aborted ? "aborted" : outcome,
    how: aborted ? "" : outcome === "win" ? them.result : me.result,
    rating: me.rating, opp: them.username, oppRating: them.rating,
    eco: pgn.match(/^\[ECO "([^"]*)"\]/m)?.[1] ?? "",
    opening: openingOf(pgn.match(/^\[ECOUrl "([^"]*)"\]/m)?.[1] ?? g.eco),
    accuracy: typeof acc === "number" ? Math.round(acc * 10) / 10 : null,
    moves: movesOf(moves, g.fen),
    ...(withPgn ? { pgn: moves } : {}),
  };
}

const HOW: Record<string, string> = {
  checkmated: "checkmate", resigned: "resignation", timeout: "timeout", abandoned: "abandonment", agreed: "agreement",
  repetition: "repetition", stalemate: "stalemate", insufficient: "insufficient material", "50move": "50-move rule",
  timevsinsufficient: "timeout vs insufficient material", bughousepartnerlose: "partner lost", kingofthehill: "king of the hill",
  threecheck: "three-check",
};
export const howLabel = (code: string) => HOW[code] ?? code;

const RESULT: Record<ExportResult, string> = { win: "Win", loss: "Loss", draw: "Draw", aborted: "Aborted" };

/** "10 min", "3+2", "30 sec", "1 day". */
export function fmtControl(tc: string): string {
  const daily = tc.match(/^1\/(\d+)$/);
  if (daily) {
    const days = Number(daily[1]) / 86400;
    return `${days} ${days === 1 ? "day" : "days"}`;
  }
  const m = tc.match(/^(\d+)(?:\+(\d+))?$/);
  if (!m) return tc;
  const base = Number(m[1]);
  const b = base % 60 === 0 ? String(base / 60) : `${base}s`;
  if (m[2] != null) return `${b}+${m[2]}`;
  return base % 60 === 0 ? `${b} min` : `${base} sec`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const classLabel = (g: ExportGame) => `${cap(g.timeClass)}${g.rules === "chess" ? "" : ` (${g.rules})`}`;

/** Wins, losses, draws and aborted games. */
function tally(games: ExportGame[]) {
  const t = { games: games.length, win: 0, loss: 0, draw: 0, aborted: 0 };
  for (const g of games) t[g.result]++;
  return t;
}

const plural = (n: number, one: string, many = `${one}s`) => `${fmtNum(n)} ${n === 1 ? one : many}`;

function record(t: ReturnType<typeof tally>) {
  const parts = [plural(t.win, "win"), plural(t.loss, "loss", "losses"), plural(t.draw, "draw")];
  if (t.aborted) parts.push(`${fmtNum(t.aborted)} aborted`);
  return parts.join(", ");
}

/**
 * The lines above the games: ratings now, the totals and the days covered, and each time
 * control's games and record (most played first).
 */
export function chessHeader(games: ExportGame[], ratings: RatingLine[]): string {
  const lines: string[] = [];
  if (ratings.length) {
    lines.push(`Ratings now: ${ratings.map((r) => `${r.label} ${r.rating}${r.best != null ? ` (best ${r.best})` : ""}`).join(" · ")}`);
  }
  if (!games.length) return [...lines, "No games."].join("\n");
  const days = games.map((g) => g.end);
  const first = logicalToday(new Date(Math.min(...days) * 1000));
  const last = logicalToday(new Date(Math.max(...days) * 1000));
  const all = tally(games);
  lines.push(`${plural(all.games, "game")}, ${first} to ${last}: ${record(all)}`);
  const byClass = new Map<string, ExportGame[]>();
  for (const g of games) byClass.set(classLabel(g), [...(byClass.get(classLabel(g)) ?? []), g]);
  const classes = [...byClass].sort((a, b) => b[1].length - a[1].length);
  lines.push(...classes.map(([label, gs]) => `- ${label}: ${plural(gs.length, "game")}, ${record(tally(gs))}`));
  return lines.join("\n");
}

type Row = Record<string, string>;

/** A game in markdown: what happened on the heading, then the link, the note and the moves. */
function entry(r: Row): string {
  const head = [
    `${r.date} ${r.time}`,
    `${r.cls} ${r.control}`.trim(),
    `${r.color} vs ${r.opp} (${r.opp_rating})`,
    r.how ? `${r.result} by ${r.how}` : r.result,
    `${r.rating} after`,
    r.rated === "yes" ? "" : "Unrated",
    [r.eco, r.opening].filter(Boolean).join(" "),
    r.accuracy ? `accuracy ${r.accuracy}` : "",
    r.moves ? `${r.moves} moves` : "",
  ].filter(Boolean).join(" · ");
  return [`### ${head}`, r.url, r.note, r.pgn].filter(Boolean).join("\n\n");
}

/**
 * Every game, newest first, with the owner's note (game URL -> note) on it. PGN only when
 * `pgn` is on (each game then carries its moves). The date is the app's 4 AM day.
 */
export function chessExport(games: ExportGame[], ratings: RatingLine[], notes: Record<string, string>, pgn = false): TabExport {
  const newest = [...games].sort((a, b) => b.end - a.end);
  return {
    title: "Chess",
    intro: chessHeader(newest, ratings),
    columns: [
      { key: "date", label: "Date" }, { key: "time", label: "Time" }, { key: "cls", label: "Time class" },
      { key: "control", label: "Control" }, { key: "color", label: "Colour" }, { key: "opp", label: "Opponent" },
      { key: "opp_rating", label: "Opponent rating" }, { key: "rating", label: "My rating after" },
      { key: "result", label: "Result" }, { key: "how", label: "How" }, { key: "rated", label: "Rated" },
      { key: "eco", label: "ECO" }, { key: "opening", label: "Opening" }, { key: "accuracy", label: "Accuracy" },
      { key: "moves", label: "Moves" }, { key: "url", label: "Game" }, { key: "note", label: "Note" },
      ...(pgn ? [{ key: "pgn", label: "PGN" }] : []),
    ],
    rows: newest.map((g) => {
      const at = new Date(g.end * 1000);
      return {
        date: logicalToday(at), time: toHM(at), cls: classLabel(g), control: fmtControl(g.control),
        color: g.color === "white" ? "White" : "Black", opp: g.opp, opp_rating: String(g.oppRating), rating: String(g.rating),
        result: RESULT[g.result], how: g.how ? howLabel(g.how) : "", rated: g.rated ? "yes" : "no",
        eco: g.eco, opening: g.opening, accuracy: g.accuracy == null ? "" : String(g.accuracy),
        moves: g.moves == null ? "" : String(g.moves), url: g.url, note: notes[g.url] ?? "",
        ...(pgn ? { pgn: g.pgn ?? "" } : {}),
      };
    }),
    entry,
  };
}
