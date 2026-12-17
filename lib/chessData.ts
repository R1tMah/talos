"use client";

// The Chess tab's data: /api/chess, refetched when the app comes back to the foreground
// (games played on chess.com show up without a reload), plus the owner's notes on games
// (public.chess_notes, keyed by the game's chess.com URL since games aren't stored).

import { FLAGS } from "@/lib/flags";
import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { MONTHS_DEFAULT, type ChessData } from "./chess";
import type { Json } from "./database.types";
import { loadChess } from "./loadChess";
import { announceWrite, useDataChanged } from "./undo";

export function useChess(key: string | null | undefined, months = MONTHS_DEFAULT, mode: "home" | "chess" | "push" = "chess") {
  const [answer, setAnswer] = useState<{ key: string; data: ChessData | null }>();
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const latest = useRef(0);
  const pendingLink = useRef(mode === "push");

  const load = useCallback(async (refresh = false) => {
    if (!key) return;
    const id = ++latest.current;
    setLoading(true);
    try {
      const reason = refresh ? "refresh" : pendingLink.current ? "push" : mode === "home" ? "home" : "chess";
      pendingLink.current = false;
      const data = await loadChess(key, months, reason);
      if (id !== latest.current) return;
      setAnswer({ key, data });
      setFailed(false);
    } catch {
      if (id === latest.current) setFailed(true);
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [key, months, mode]);

  useEffect(() => {
    if (!key) {
      setAnswer(undefined);
      setFailed(false);
      setLoading(false);
      return;
    }
    load();
    const onShow = () => document.visibilityState === "visible" && load();
    if (FLAGS.automaticRequests) document.addEventListener("visibilitychange", onShow);
    return () => {
      latest.current++;
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [key, load]);

  const current = answer?.key === key ? answer : undefined;
  return { data: current?.data ?? null, failed, off: key === null || current?.data === null, loading, reload: () => load(true) };
}

/**
 * Live notes on these games: game URL -> note. `loaded` is true once the notes for exactly
 * these games have been read, so a missing note means there is none (not "not read yet").
 * Call `reload` after a write.
 */
export function useChessNotes(urls: string[]) {
  const [read, setRead] = useState<{ key: string; notes: Record<string, string> } | null>(null);
  const key = urls.join("\n");
  // Every read is of the games shown now (a reload from a save started on another day reads
  // this day's), and only the latest read lands, so a slow one can't replace a newer one.
  const shown = useRef(key);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const id = ++latest.current;
    const k = shown.current;
    const list = k ? k.split("\n") : [];
    if (!list.length) return setRead({ key: k, notes: {} });
    const res = await createClient().from("chess_notes").select("game_url, body").in("game_url", list).is("deleted_at", null);
    if (id !== latest.current) return;
    if (res.error) return; // keep what's shown; the games still work without notes
    setRead({ key: k, notes: Object.fromEntries(res.data.map((r) => [r.game_url, r.body])) });
  }, []);

  useDataChanged(reload);

  useEffect(() => {
    shown.current = key;
    reload();
  }, [key, reload]);

  return { notes: read?.notes ?? {}, loaded: read?.key === key, reload };
}

export type NoteResult = { status: "saved" } | { status: "failed" };

/** One write: blank text removes the note; anything else adds or replaces it, saved as typed. */
export const chessNotesApi = {
  set: async (url: string, body: string): Promise<NoteResult> => {
    const res = await createClient().rpc("set_chess_note", { p_url: url, p_body: body });
    const out = res.data as { status?: string; row?: Json; action_id?: string | null } | null;
    if (res.error || !out) return { status: "failed" };
    announceWrite("chess_notes", out);
    return out.status === "saved" || out.status === "not_found" ? { status: "saved" } : { status: "failed" };
  },
};
