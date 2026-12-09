"use client";

// Loads Chess's export: every chess.com month through /api/chess/export, one month at a
// time (chess.com asks for no parallel bursts), then every note on a game.

import { createClient } from "@/utils/supabase/client";
import { chessExport, type ExportGame, type RatingLine } from "./chessExport";
import { ExportError, type ExportOption, type TabExport } from "./exportTab";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2024/03" -> "March 2024". */
export const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Every note on a game, by game URL, a page at a time (a read returns at most 1,000 rows). */
async function loadAllNotes(): Promise<Record<string, string> | null> {
  const notes: Record<string, string> = {};
  for (let from = 0; ; from += 1000) {
    const res = await createClient().from("chess_notes").select("game_url, body").is("deleted_at", null)
      .order("game_url").range(from, from + 999);
    if (res.error || !res.data) return null;
    for (const r of res.data) notes[r.game_url] = r.body;
    if (res.data.length < 1000) return notes;
  }
}

/**
 * Every game in every month, with notes. A month that fails stops the export with an
 * ExportError naming it, rather than leaving its games out. `progress` hears which month
 * it's on.
 */
export async function loadChessExport(pgn = false, progress?: (text: string) => void): Promise<TabExport> {
  progress?.("Reading chess.com…");
  const index = await getJson<{ ratings: RatingLine[]; months: string[] }>("/api/chess/export");
  if (!index) throw new ExportError("Couldn't reach chess.com.");
  const games: ExportGame[] = [];
  for (const [i, m] of index.months.entries()) {
    progress?.(`Loading ${monthLabel(m)}, ${i + 1} of ${index.months.length}…`);
    const month = await getJson<{ games: ExportGame[] }>(`/api/chess/export?month=${m}${pgn ? "&pgn=1" : ""}`);
    if (!month) throw new ExportError(`Couldn't load ${monthLabel(m)} from chess.com.`);
    games.push(...month.games);
  }
  progress?.("Loading notes…");
  const notes = await loadAllNotes();
  if (!notes) throw new ExportError("Couldn't load your notes on games.");
  return chessExport(games, index.ratings, notes, pgn);
}

/** "Include PGN" on Chess's export: the same log with each game's moves. */
export const pgnOption: ExportOption = { label: "PGN", load: (progress) => loadChessExport(true, progress) };
