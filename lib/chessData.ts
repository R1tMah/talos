"use client";

// The Chess tab's data: /api/chess, refetched when the app comes back to the foreground
// (games played on chess.com show up without a reload), plus the owner's notes on games
// (public.chess_notes, keyed by the game's chess.com URL since games aren't stored).

import { FLAGS } from "@/lib/flags";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createClient } from "@/utils/supabase/client";
import { MONTHS_DEFAULT, type ChessData } from "./chess";
import type { Json } from "./database.types";
import { lastKnownSet } from "./lastKnownSet";
import { announceWrite, useDataChanged } from "./undo";

// Whether this user has no chess.com username, as last answered on this device. Only
// /api/chess knows (a 403 after a chess.com round trip), so starting from "on" showed the
// Chess card on every reload for people without chess.
const offStore = lastKnownSet<"off">("talos.chessOff");
const readOff = () => {
  const s = offStore.get();
  return s === null ? null : s.has("off");
};

/**
 * Ratings and the games in the last `months` monthly archives. When `months` changes, the
 * data already loaded stays shown (with `loading` on) until the bigger range arrives; only
 * the latest request's answer is kept.
 */
export function useChess(months = MONTHS_DEFAULT, enabled = true) {
  const [data, setData] = useState<ChessData | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const off = useSyncExternalStore(offStore.subscribe, readOff, () => null);
  const latest = useRef(0);

  const load = useCallback(async (refresh = false) => {
    const id = ++latest.current;
    setLoading(true);
    try {
      const q = [months !== MONTHS_DEFAULT ? `months=${months}` : "", refresh ? "refresh" : ""].filter(Boolean).join("&");
      const res = await fetch(`/api/chess${q ? `?${q}` : ""}`, { cache: "no-store" });
      if (res.status === 403 && (await res.json().catch(() => null))?.off === "chess") {
        if (id === latest.current) offStore.set(new Set(["off"]));
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      const next = (await res.json()) as ChessData;
      if (id !== latest.current) return;
      offStore.set(new Set());
      setData(next);
      setFailed(false);
    } catch {
      if (id === latest.current) setFailed(true);
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [months]);

  useEffect(() => {
    if (!enabled) return;
    load();
    if (!FLAGS.automaticRequests) return;
    const onShow = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, [load, enabled]);

  // `off`: this user has no chess.com username in Settings; null until known on this device.
  return { data, failed, off, loading, reload: () => load(true) };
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
