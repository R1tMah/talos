"use client";

// Loads Chess's export: every game since CHESS_EXPORT_FROM through /api/chess/export, one
// chess.com month at a time (chess.com asks for no parallel bursts), then the notes on games.

import { createClient } from "@/utils/supabase/client";
import { chessExport, type ExportGame, type RatingLine } from "./chessExport";
import { CHESS_EXPORT_FROM } from "./chessExportFrom";
import { logicalToday } from "./date";
import { ExportError, type TabExport } from "./exportTab";
import { monthsSince } from "./monthsSince";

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
 * Every game from CHESS_EXPORT_FROM on, with notes. A month that fails stops the export
 * with an ExportError naming it, rather than leaving its games out. `progress` hears which
 * month it's on.
 */
export async function loadChessExport(pgn = false, progress?: (text: string) => void): Promise<TabExport> {
  progress?.("Reading chess.com…");
  const index = await getJson<{ ratings: RatingLine[]; months: string[] }>("/api/chess/export");
  if (!index) throw new ExportError("Couldn't reach chess.com.");
  const games: ExportGame[] = [];
  // A day early: the app's 4 AM day can start in the previous UTC month.
  const months = monthsSince(index.months, new Date(Date.parse(`${CHESS_EXPORT_FROM}T00:00:00Z`) - 86_400_000));
  for (const [i, m] of months.entries()) {
    progress?.(`Loading ${monthLabel(m)}, ${i + 1} of ${months.length}…`);
    const month = await getJson<{ games: ExportGame[] }>(`/api/chess/export?month=${m}${pgn ? "&pgn=1" : ""}`);
    if (!month) throw new ExportError(`Couldn't load ${monthLabel(m)} from chess.com.`);
    games.push(...month.games.filter((g) => logicalToday(new Date(g.end * 1000)) >= CHESS_EXPORT_FROM));
  }
  progress?.("Loading notes…");
  const notes = await loadAllNotes();
  if (!notes) throw new ExportError("Couldn't load your notes on games.");
  const out = chessExport(games, index.ratings, notes, pgn);
  return { ...out, intro: `Games since ${CHESS_EXPORT_FROM}.\n${out.intro}` };
}
