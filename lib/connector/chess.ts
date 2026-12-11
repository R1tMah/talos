// The connector's chess tools: the owner talks through a game on chess.com with Claude,
// then asks for it "on that game". recent_chess_games finds the game, chess_game_moves gives
// its moves so the owner's remarks can be tied to move numbers, and write_chess_note saves
// the review through set_chess_note (20261113120000_chess_notes.sql), the write the Chess
// tab's note sheet uses, so undo_last reverts it.
//
// Games are read live from chess.com through lib/chessFetch.ts (nothing is stored) and
// shaped by the export's exportGameOf. A note is keyed by the game's URL exactly as
// chess.com gives it, so a URL passed in is matched by its game id and the note is saved
// under chess.com's own spelling of it.

import { chessUsername } from "@/lib/chessUsername";
import { exportGameOf, fmtControl, howLabel, type ExportGame } from "@/lib/chessExport";
import { archive, monthPath } from "@/lib/chessFetch";
import { NO_SOURCE, noChange, ownerDay, refused, sourceText, str } from "./args";
import type { ConnectorDb, ConnectorTool, ToolOutcome } from "./types";

export const WRITE_CHESS_NOTE_TOOL = "mcp:write_chess_note";

/** This month and the two before it (UTC, like chess.com's archives): the games a note can go on from here. */
const MONTHS = 3;
const LIMIT_DEFAULT = 10;
const LIMIT_MAX = 30;
const NOTE_MAX = 10_000;

/**
 * The user's games in the last MONTHS archives, newest first. The live months are refetched
 * every call: the game they just finished is the one they ask about.
 */
async function recentGames(username: string, now: Date): Promise<ExportGame[]> {
  const user = username.toLowerCase();
  const months = await Promise.all(Array.from({ length: MONTHS }, (_, back) => archive(user, monthPath(back, now), now, true).p));
  return months
    .flatMap((a) => a.games ?? [])
    .map((g) => exportGameOf(g, true, username))
    .filter((g) => g !== null)
    .sort((a, b) => b.end - a.end);
}

/** chess.com's game id ("live/123456789") from any spelling of its URL, or null. */
function gameKey(url: string): string | null {
  const m = url.match(/chess\.com\/(?:[a-z]{2}\/)?game\/(live|daily)\/(\d+)/i);
  return m ? `${m[1].toLowerCase()}/${m[2]}` : null;
}

/** The connector user's chess.com username (RLS: their settings row), or a refusal when chess is off for them. */
async function usernameOf(db: ConnectorDb): Promise<{ refusal: ToolOutcome; username?: never } | { refusal?: never; username: string }> {
  const { data, error } = await db.from("settings").select("chess_username").eq("id", 1).maybeSingle();
  if (error) return { refusal: refused("Couldn't read the chess.com username.", "unavailable") };
  if (!data?.chess_username) return { refusal: refused("Chess is off for this account: set a chess.com username in TALOS Settings.", "not_found") };
  return { username: data.chess_username };
}

/** The user's game at this URL among the recent ones, or a refusal saying why there's none. */
async function findGame(db: ConnectorDb, raw: unknown, now: Date) {
  const url = str(raw);
  if (!url) return { refusal: refused("url is required: the game's chess.com URL from recent_chess_games.", "invalid_input") };
  const key = gameKey(url);
  if (!key) return { refusal: refused(`${url} isn't a chess.com game URL. Pass a url from recent_chess_games.`, "invalid_input") };
  const user = await usernameOf(db);
  if (user.refusal) return { refusal: user.refusal };
  const game = (await recentGames(user.username, now)).find((g) => gameKey(g.url) === key);
  if (!game) {
    return { refusal: refused(`${url} isn't one of your chess.com games from the last ${MONTHS} months, so nothing was written. Call recent_chess_games and use one of its urls.`, "not_found") };
  }
  return { game };
}

async function liveNotes(db: ConnectorDb, urls: string[]): Promise<Map<string, string>> {
  if (!urls.length) return new Map();
  const { data, error } = await db.from("chess_notes").select("game_url, body").in("game_url", urls).is("deleted_at", null);
  if (error) throw new Error("couldn't read chess notes");
  return new Map((data ?? []).map((r) => [r.game_url, r.body]));
}

function ago(sec: number, now: Date): string {
  const min = Math.max(0, Math.floor((now.getTime() / 1000 - sec) / 60));
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 48) return min % 60 ? `${h} h ${min % 60} min ago` : `${h} h ago`;
  return `${Math.floor(h / 24)} days ago`;
}

/** "Wed, Dec 9, 3:42 PM" in the owner's timezone. */
const endedIn = (sec: number, timeZone: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(sec * 1000));

const recentChessGames: ConnectorTool = {
  name: "recent_chess_games",
  title: "Recent chess games",
  description:
    "The owner's most recent chess.com games, newest first (finished games only: chess.com lists a game once it ends). " +
    "Use it when the owner asks to put what they said during a game on that game ('put this on that game', 'save notes for that one'). " +
    "Pick the game by when they were talking: normally the newest. If there's any doubt (several games close together, or what they said doesn't fit), " +
    "confirm it in one line before writing, e.g. 'The 10 min loss as Black vs Foo (1432), 12 min ago?'. " +
    "Each game has its url (pass it to chess_game_moves and write_chess_note), when it ended in the owner's timezone and how long ago, colour, opponent and rating, " +
    "the owner's rating after, result and how it ended, time control, opening when chess.com names one, move count, and has_note. " +
    "Then call chess_game_moves for that game before writing the note.",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      limit: { type: "integer", minimum: 1, maximum: LIMIT_MAX, description: `How many games, newest first. Defaults to ${LIMIT_DEFAULT}.` },
    },
  },

  async run(db, input, { now }) {
    const n = input.limit;
    const limit = typeof n === "number" && Number.isFinite(n) ? Math.min(LIMIT_MAX, Math.max(1, Math.floor(n))) : LIMIT_DEFAULT;
    const user = await usernameOf(db);
    if (user.refusal) return user.refusal;
    const { timezone } = await ownerDay(db, now);
    const games = (await recentGames(user.username, now)).slice(0, limit);
    const notes = await liveNotes(db, games.map((g) => g.url));
    return {
      status: "ok",
      data: {
        timezone,
        games: games.map((g) => ({
          url: g.url,
          ended: endedIn(g.end, timezone),
          ago: ago(g.end, now),
          color: g.color,
          opponent: g.opp,
          opponent_rating: g.oppRating,
          my_rating: g.rating,
          result: g.result,
          how: g.how ? howLabel(g.how) : null,
          time_control: `${g.timeClass} ${fmtControl(g.control)}`.trim(),
          rated: g.rated,
          opening: g.opening || null,
          moves: g.moves,
          has_note: notes.has(g.url),
        })),
        ...(games.length ? {} : { note: `No games in the last ${MONTHS} months on chess.com.` }),
      },
    };
  },
};

const chessGameMoves: ConnectorTool = {
  name: "chess_game_moves",
  title: "A chess game's moves",
  description:
    "One of the owner's chess.com games in full: its moves in SAN, numbered ('1. e4 e5 2. Nf3 Nc6 …'), and the note already on it, if any. " +
    "Use it before write_chess_note to tie what the owner said ('my knight here', 'I blundered around move 20') to real move numbers. " +
    "Only claim a move number when these moves show it. No engine analysis is available.",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["url"],
    properties: { url: { type: "string", description: "The game's url from recent_chess_games." } },
  },

  async run(db, input, { now }) {
    const found = await findGame(db, input.url, now);
    if (found.refusal) return found.refusal;
    const g = found.game;
    const note = (await liveNotes(db, [g.url])).get(g.url) ?? null;
    return {
      status: "ok",
      data: {
        url: g.url,
        color: g.color,
        opponent: g.opp,
        result: g.result,
        how: g.how ? howLabel(g.how) : null,
        opening: g.opening || null,
        moves: g.pgn ?? "",
        note,
      },
    };
  },
};

/** The note to save: the text alone, or under what's there with a blank line between. */
function noteBody(existing: string | null, text: string, mode: "append" | "replace"): string {
  if (mode === "replace" || existing == null) return text;
  return `${existing.replace(/\s+$/, "")}\n\n${text}`;
}

const writeChessNote: ConnectorTool = {
  name: "write_chess_note",
  title: "Write a chess game's note",
  description:
    "Saves a review note on one of the owner's chess.com games; they see it under the game in TALOS's Chess tab. One note per game. " +
    "Call it only after the owner asks for it ('put this on that game'), with the game's url from recent_chess_games, after reading its moves with chess_game_moves. " +
    "text is a short review, plain text: the tab keeps line breaks but shows no markdown, so no #, ** or tables. Use short headed sections, one per line followed by its points as '- ' lines:\n" +
    "'What I noticed:' the owner's own remarks from during the game, condensed, in their words, each tied to a move number when the moves support it ('Move 14, Nd5: didn't like my knight here.');\n" +
    "'Key moments:' the mistakes or turning points the owner named or the moves plainly show;\n" +
    "'To study:' one to three concrete things.\n" +
    "Never invent analysis: nothing the owner didn't say and the moves don't show. Label anything that is your own observation, not theirs, with '(Claude)'. " +
    "mode: 'append' (the default) keeps any note already there and adds this below it after a blank line. 'replace' overwrites the existing note: use it only when the owner asks to replace or rewrite it. " +
    "The result is saved, with the whole note as it now reads (undo_last reverts it), or refused (say why).",
  annotations: { readOnlyHint: false, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["url", "text", "source_text"],
    properties: {
      url: { type: "string", description: "The game's url from recent_chess_games." },
      text: { type: "string", description: "The review note, plain text with line breaks." },
      mode: { type: "string", enum: ["append", "replace"], description: "append (default) adds below any existing note; replace overwrites it, only when the owner asks." },
      source_text: { type: "string", description: "The owner's messages about this game and their request to save it, copied exactly, one per line." },
    },
  },

  async run(db, input, { now }) {
    if (!sourceText(input)) return NO_SOURCE;
    const mode = input.mode == null || input.mode === "" ? "append" : input.mode;
    if (mode !== "append" && mode !== "replace") return refused("mode must be 'append' or 'replace'.", "invalid_input");
    const text = typeof input.text === "string" ? input.text.trim() : "";
    if (!text) return refused("text is required: the note to save. A note can't be cleared from here; that's done in the Chess tab.", "invalid_input");
    if (text.length > NOTE_MAX) return refused(`The note is over ${NOTE_MAX.toLocaleString("en-US")} characters, so it wasn't saved. Make it shorter.`, "too_long");

    const found = await findGame(db, input.url, now);
    if (found.refusal) return found.refusal;
    const g = found.game;
    const { timezone } = await ownerDay(db, now);
    const existing = (await liveNotes(db, [g.url])).get(g.url) ?? null;
    const body = noteBody(existing, text, mode);
    if (body === existing) return noChange("The note on that game already says exactly that.");

    const { data, error } = await db.rpc("set_chess_note", { p_url: g.url, p_body: body, p_tool: WRITE_CHESS_NOTE_TOOL });
    const out = data as { status?: string; row?: { id?: string; body?: string }; action_id?: string | null } | null;
    if (error || out?.status !== "saved" || !out.row?.id) throw new Error("set_chess_note failed");
    const verb = existing == null ? "Added a note" : mode === "replace" ? "Replaced the note" : "Added to the note";
    return {
      status: "saved",
      receipt: {
        summary: `${verb} on the ${g.result} as ${g.color === "white" ? "White" : "Black"} vs ${g.opp} (${g.oppRating}), ${endedIn(g.end, timezone)}.`,
        table: "chess_notes",
        row_id: out.row.id,
        logical_date: null,
        action_id: out.action_id ?? null,
        url: g.url,
        mode,
        note: String(out.row.body ?? body),
      },
    };
  },
};

export const chessTools: ConnectorTool[] = [recentChessGames, chessGameMoves, writeChessNote];
