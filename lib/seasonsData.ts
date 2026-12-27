"use client";

// Long Term: the owner's seasons and their dated updates, stored verbatim. Writes go
// through the database functions (actions row per write, so Undo works).

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { Json } from "./database.types";
import { announceWrite, useDataChanged } from "./undo";
import { privateOpener } from "./privateJournals/privateOpener";
import { sealForDevice } from "./privateJournals/sealForDevice";
import { unlessLocked } from "./privateJournals/unlessLocked";

export interface SeasonNote {
  id: string;
  date: string | null;
  label: string | null;
  body: string;
  /** Private, and this device hasn't unlocked: body is empty, never the encrypted text. */
  locked?: boolean;
}
/** A season. The newest (highest position) is the current one; its dates are optional and only shown. */
export interface Season {
  id: string;
  position: number;
  name: string;
  plan: string;
  /** Private, and this device hasn't unlocked: plan is empty, never the encrypted text. */
  planLocked?: boolean;
  /** YYYY-MM-DD, or null when not set. */
  startsOn: string | null;
  endsOn: string | null;
  notes: SeasonNote[];
}

/** "invalid": the database refused the input (an empty name, or an end before the start). */
export type WriteResult = { status: "saved"; id?: string } | { status: "not_found" } | { status: "invalid" } | { status: "failed" };

/** Every season, newest (current) first, with its notes in the order written; null when a read fails. */
export async function loadSeasons(): Promise<Season[] | null> {
  const db = createClient();
  const [s, n] = await Promise.all([
    db.from("seasons").select("id, position, name, plan, starts_on, ends_on").is("deleted_at", null).order("position", { ascending: false }),
    db.from("season_notes").select("id, season_id, noted_on, label, body, position").is("deleted_at", null).order("position"),
  ]);
  if (s.error || n.error) return null;
  const open = await privateOpener();
  return Promise.all(s.data.map(async ({ starts_on, ends_on, plan, ...x }) => {
    const p = await open(plan);
    const notes = await Promise.all(n.data.filter((m) => m.season_id === x.id).map(async (m) => {
      const b = await open(m.body);
      return { id: m.id, date: m.noted_on, label: m.label, body: b.text ?? "", ...(b.locked ? { locked: true } : {}) };
    }));
    return { ...x, plan: p.text ?? "", ...(p.locked ? { planLocked: true } : {}), startsOn: starts_on, endsOn: ends_on, notes };
  }));
}

/** Every season, newest (current) first; each season's notes in the order written. */
export function useSeasons() {
  const [rows, setRows] = useState<Season[] | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    const d = await loadSeasons();
    setFailed(!d);
    if (d) setRows(d);
  }, []);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);
  return { rows, failed, reload };
}

function parse(table: string, res: { data: Json | null; error: unknown }): WriteResult {
  const out = res.data as { status?: string; row?: { id?: string } } | null;
  if (res.error || !out) return { status: "failed" };
  announceWrite(table, out as { row?: Json; action_id?: string | null });
  if (out.status === "saved") return { status: "saved", id: out.row?.id };
  return out.status === "not_found" || out.status === "invalid" ? { status: out.status } : { status: "failed" };
}

const orNull = (v: string | null) => v as string; // the functions take null; generated arg types don't say so

/** A season's plan and its updates are encrypted on this device first with private journals on; a locked device sends nothing ("failed"). */
export const seasonsApi = {
  /** Starts a new season, which becomes the current one. */
  add: (name: string, plan: string, startsOn: string | null, endsOn: string | null) => unlessLocked(async () =>
    parse("seasons", await createClient().rpc("add_season", { p_name: name, p_plan: await sealForDevice(plan), p_starts: orNull(startsOn), p_ends: orNull(endsOn) }))),
  setDates: async (id: string, startsOn: string | null, endsOn: string | null) =>
    parse("seasons", await createClient().rpc("set_season_dates", { p_id: id, p_starts: orNull(startsOn), p_ends: orNull(endsOn) })),
  update: (id: string, name: string, plan: string) => unlessLocked(async () =>
    parse("seasons", await createClient().rpc("update_season", { p_id: id, p_name: name, p_plan: await sealForDevice(plan) }))),
  remove: async (id: string) => parse("seasons", await createClient().rpc("delete_season", { p_id: id })),
  /** `label` is a heading shown beside the date ("Review"); null for a plain update. */
  addNote: (seasonId: string, date: string, body: string, label: string | null = null) => unlessLocked(async () =>
    parse("season_notes", await createClient().rpc("add_season_note", { p_season_id: seasonId, p_date: date, p_label: orNull(label), p_body: await sealForDevice(body) }))),
  updateNote: (n: SeasonNote, body: string) => unlessLocked(async () =>
    parse("season_notes", await createClient().rpc("update_season_note", { p_id: n.id, p_date: orNull(n.date), p_label: orNull(n.label), p_body: await sealForDevice(body) }))),
  removeNote: async (id: string) => parse("season_notes", await createClient().rpc("delete_season_note", { p_id: id })),
};
