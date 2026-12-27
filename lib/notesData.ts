"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { Json } from "./database.types";
import { announceWrite, useDataChanged } from "./undo";
import { toHM } from "./date";
import { PRIVATE_KINDS } from "./privateJournals/PRIVATE_KINDS";
import { privateOpener } from "./privateJournals/privateOpener";
import { sealForDevice } from "./privateJournals/sealForDevice";
import { unlessLocked } from "./privateJournals/unlessLocked";

export type NoteKind = "content" | "journal" | "personal" | "talos" | "sysdesign" | "aiassisted" | "custom" | "uncategorized";

export interface NoteEntry {
  id: string;
  date: string;
  time: string; // entry time, for display and ordering
  body: string; // verbatim
  done: boolean;
  /** Private, and this device hasn't unlocked: body is empty, never the encrypted text. */
  locked?: boolean;
}

export type WriteResult = { status: "saved"; id?: string } | { status: "not_found" } | { status: "failed" };

/** Entries of one kind (and journalId for custom journals), newest first. Call `reload` after a write. */
export function useNotes(kind: NoteKind, journalId?: string | null) {
  const [rows, setRows] = useState<NoteEntry[] | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    if (kind === "custom" && !journalId) {
      setFailed(false);
      setRows([]);
      return;
    }
    let query = createClient().from("notes").select("*").eq("kind", kind).is("deleted_at", null);
    if (kind === "custom" && journalId) query = query.eq("journal_id", journalId);
    const { data, error } = await query.order("logical_date", { ascending: false }).order("created_at", { ascending: false });
    if (error) {
      setFailed(true);
      return;
    }
    const open = await privateOpener();
    const rows = await Promise.all(data.map(async (r) => {
      const body = await open(r.body);
      return { id: r.id, date: r.logical_date, time: toHM(new Date(r.created_at)), body: body.text ?? "", done: r.done_at != null, ...(body.locked ? { locked: true } : {}) };
    }));
    setFailed(false);
    setRows(rows);
  }, [kind, journalId]);

  useDataChanged(reload);

  useEffect(() => {
    reload();
  }, [reload]);

  return { rows, failed, reload };
}

function parse(table: string, res: { data: Json | null; error: unknown }): WriteResult {
  const out = res.data as { status?: string; row?: { id: string } } | null;
  if (res.error || !out) return { status: "failed" };
  announceWrite(table, out as { row?: Json; action_id?: string | null });
  if (out.status === "saved") return { status: "saved", id: out.row?.id };
  if (out.status === "not_found") return { status: "not_found" };
  return { status: "failed" };
}

const sealIf = (kind: string, text: string) => (PRIVATE_KINDS.includes(kind) ? sealForDevice(text) : Promise.resolve(text));

/**
 * Bodies are saved exactly as given; the database functions also log an actions row. In a
 * journal, with private journals on, the text and title are encrypted on this device first, and a
 * locked device sends nothing ("failed").
 */
export const notesApi = {
  addJournalEntry: (kind: NoteKind, date: string, body: string, title: string, journalId?: string) => unlessLocked(async () =>
    parse("notes", await createClient().rpc("add_journal_entry", {
      p_kind: kind, p_date: date, p_body: await sealIf(kind, body), p_title: await sealIf(kind, title.trim()),
      ...(journalId ? { p_journal_id: journalId } : {}),
    }))),
  captureJournalEntry: (id: string, kind: string, date: string, body: string, title: string, journalId: string | null, format: string | null) => unlessLocked(async () =>
    parse("notes", await createClient().rpc("capture_journal_entry", {
      p_id: id, p_kind: kind, p_date: date, p_body: await sealIf(kind, body), p_title: await sealIf(kind, title.trim()), p_journal_id: journalId, p_body_format: format,
    }))),
  updateJournalEntry: (id: string, body: string, title: string, date: string, kind: string, journalId: string | null, format: string | null) => unlessLocked(async () =>
    parse("notes", await createClient().rpc("update_journal_entry", {
      p_id: id, p_body: await sealIf(kind, body), p_title: await sealIf(kind, title.trim()), p_date: date, p_kind: kind, p_journal_id: journalId, p_body_format: format,
    }))),
  /** "weight" notes live in the Weight tab's log, not a notepad screen. */
  add: (kind: NoteKind | "weight", date: string, body: string, journalId?: string | null) => unlessLocked(async () =>
    parse("notes", await createClient().rpc("add_note", {
      p_kind: kind, p_date: date, p_body: await sealIf(kind, body),
      ...(journalId ? { p_journal_id: journalId } : {}),
    }))),
  /** `kind` is the note's, so a journal's text is sealed; left out for a note that's never private (weight). */
  setBody: (id: string, body: string, kind?: NoteKind) => unlessLocked(async () =>
    parse("notes", await createClient().rpc("set_note_body", { p_id: id, p_body: kind ? await sealIf(kind, body) : body }))),
  setDone: async (id: string, done: boolean) => parse("notes", await createClient().rpc("set_note_done", { p_id: id, p_done: done })),
  remove: async (id: string) => parse("notes", await createClient().rpc("delete_note", { p_id: id })),
};
