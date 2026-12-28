"use client";

import { useEffect } from "react";
import { createClient } from "@/utils/supabase/client";
import type { Json } from "./database.types";
import { describeAction, describeRow, mealsUsing, type ActionRow } from "./actionText";
import { HISTORY_ERASED_TEXT } from "./HISTORY_ERASED_TEXT";
import { historyErased } from "./historyErased";
import { cancelRest } from "./workoutClock";

/**
 * App-wide undo. Every write logs an actions row; after one, a toast offers Undo.
 * Undoing says what was undone and offers Redo. All text here is built by code
 * from the stored rows, never by a model.
 */

type Row = Record<string, unknown>;
// The row descriptions live in actionText.ts (no "use client") so the MCP connector can share them.
export { describeAction, describeRow, mealsUsing, verbOf, type ActionRow } from "./actionText";

export interface ToastAction {
  label: string;
  run: () => void;
}
export interface ToastMsg {
  text: string;
  action?: ToastAction;
  tone?: "ok" | "error";
}

const TOAST = "talos:toast";
const CHANGED = "talos:data-changed";
const REVERTED = "talos:action-reverted";

export function showToast(t: ToastMsg) {
  window.dispatchEvent(new CustomEvent<ToastMsg>(TOAST, { detail: t }));
}

export function onToast(cb: (t: ToastMsg) => void) {
  const h = (e: Event) => cb((e as CustomEvent<ToastMsg>).detail);
  window.addEventListener(TOAST, h);
  return () => window.removeEventListener(TOAST, h);
}

/** Tell open screens their data changed (after an undo or redo). */
export const dataChanged = () => window.dispatchEvent(new Event(CHANGED));

/** Reload a screen's data whenever an undo or redo happens anywhere. */
export function useDataChanged(reload: () => void) {
  useEffect(() => {
    window.addEventListener(CHANGED, reload);
    return () => window.removeEventListener(CHANGED, reload);
  }, [reload]);
}

/**
 * After any Undo or Redo, wherever it was tapped (Chat's card, a toast, another screen): which
 * original action it was, and whether that is now undone. Chat keeps its receipts in step.
 */
export function onActionReverted(cb: (e: { actionId: string; undone: boolean }) => void) {
  const h = (e: Event) => cb((e as CustomEvent<{ actionId: string; undone: boolean }>).detail);
  window.addEventListener(REVERTED, h);
  return () => window.removeEventListener(REVERTED, h);
}

export type UndoResult =
  | { status: "done"; text: string; redoId: string | null }
  | { status: "nothing" | "conflict" | "failed" };

/** Reverts one action (or the latest when no id), then reports it with a Redo link. */
export async function undo(actionId?: string | null): Promise<UndoResult> {
  const { data, error } = await createClient().rpc("undo_action", actionId ? { p_action_id: actionId } : {});
  const out = data as { status?: string; kind?: string; detail?: string; meals?: unknown; action?: ActionRow; redo_id?: string | null } | null;
  // An Undo that raced a purge is stopped by keep_resume_purged (the trigger in the slice 4
  // migration): the same "can't be restored" message as the conflict below.
  if (error && error.code === "23514" && /purged file cannot be restored/.test(error.message ?? "")) {
    // keep_job_attachment_purged (20261208150000_job_attachments) raises the same for attachments.
    showToast({ text: /^job_attachments /.test(error.message ?? "") ? PURGED_ATTACHMENT : PURGED, tone: "error" });
    return { status: "conflict" };
  }
  if (error || !out) return finish({ status: "failed" });
  if (out.status === "nothing") return finish({ status: "nothing" });
  if (out.status === "conflict") {
    if (historyErased(out.action)) {
      showToast({ text: HISTORY_ERASED_TEXT, tone: "error" });
      return { status: "conflict" };
    }
    // Bringing a weight back onto a day that has another one would leave two (undo_action refuses it).
    if (out.detail === "day_taken") {
      showToast({ text: "That day already has another weight, so it wasn't brought back.", tone: "error" });
      return { status: "conflict" };
    }
    // Removing a saved food a live saved meal lists as an ingredient (undo_action refuses it, as delete_food does).
    if (out.detail === "food_in_meal") {
      showToast({ text: `${mealsUsing(out.meals)}, so it wasn't removed.`, tone: "error" });
      return { status: "conflict" };
    }
    // A resume whose file was purged can never come back; say so rather than "changed since".
    if (out.action?.table_name === "application_resumes" && (await isPurged(out.action as ActionRow & { row_id?: string }))) {
      showToast({ text: PURGED, tone: "error" });
      return { status: "conflict" };
    }
    if (out.action?.table_name === "job_attachments" && (await isAttachmentPurged(out.action as ActionRow & { row_id?: string }))) {
      showToast({ text: PURGED_ATTACHMENT, tone: "error" });
      return { status: "conflict" };
    }
    return finish({ status: "conflict" });
  }
  if (out.status !== "done" || !out.action) return finish({ status: "failed" });
  const what = describeAction(out.action);
  // Undoing a set also stops the rest countdown it started.
  if (out.action.table_name === "sets" && out.kind !== "redo") cancelRest();
  // `action` is the original either way (undo_action describes a redo by what it reverts).
  window.dispatchEvent(new CustomEvent(REVERTED, { detail: { actionId: out.action.id, undone: out.kind !== "redo" } }));
  return finish({ status: "done", text: out.kind === "redo" ? `Redid: ${what}` : `Undid: ${what}`, redoId: out.redo_id ?? null });
}

/** Undo for a Google Calendar event chat added: deletes it there (a weekly event's whole series). No Redo. */
export async function undoCalendarEvent(ev: { calendarId: string; eventId: string }): Promise<boolean> {
  try {
    const res = await fetch("/api/google/events/undo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ev) });
    if (res.ok) {
      showToast({ text: "Undid: removed it from Google Calendar" });
      return true;
    }
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    showToast({ text: body.error ?? "Failed", tone: "error" });
  } catch {
    showToast({ text: "Failed", tone: "error" });
  }
  return false;
}

const PURGED = "That resume file was purged, so it can't be restored.";

/** Whether the resume row an action logged has been purged (its file deleted for good). */
async function isPurged(a: { row_id?: string }): Promise<boolean> {
  if (!a.row_id) return false;
  const { data } = await createClient().from("application_resumes").select("pdf_purged_at").eq("id", a.row_id).maybeSingle();
  return !!data?.pdf_purged_at;
}

const PURGED_ATTACHMENT = "That attachment's file was purged, so it can't be restored.";

/** The same for a job attachment (its file_purged_at). */
async function isAttachmentPurged(a: { row_id?: string }): Promise<boolean> {
  if (!a.row_id) return false;
  const { data } = await createClient().from("job_attachments").select("file_purged_at").eq("id", a.row_id).maybeSingle();
  return !!data?.file_purged_at;
}

function finish(r: UndoResult): UndoResult {
  if (r.status === "done") {
    dataChanged();
    const redoId = r.redoId;
    showToast({ text: r.text, action: redoId ? { label: "Redo", run: () => undo(redoId) } : undefined });
  } else if (r.status === "nothing") showToast({ text: "Nothing to undo." });
  else if (r.status === "conflict") showToast({ text: "That entry changed since, so it wasn't undone.", tone: "error" });
  else showToast({ text: "Failed", tone: "error" });
  return r;
}

/**
 * Call after a successful write from a tab: shows "Saved: ... · Undo".
 * `out` is the jsonb a write function returned ({ row, action_id }).
 */
export function announceWrite(table: string, out: { row?: Json; action_id?: string | null; action_ids?: string[] | null } | null) {
  if (!out?.action_id) return; // unchanged text etc.: nothing was written
  const row = out.row as Row | undefined;
  const verb = row?.deleted_at ? "Deleted" : "Saved";
  const actionId = out.action_id;
  // One write that changed several rows (e.g. a saved spending taking a meal's link from
  // another one) lists every action; the one Undo reverts them all, newest first.
  const all = [actionId, ...(out.action_ids ?? []).filter((id) => id !== actionId).reverse()];
  const run = all.length > 1 ? () => void revertAll(all, actionId) : () => void undo(actionId);
  showToast({ text: `${verb}: ${describeRow(table, row ?? null)}`, action: { label: "Undo", run } });
}

/**
 * Reverts several actions of one write, all or none (undo_actions runs them in one
 * transaction), and says what happened to `main`. Its Redo replays them in the opposite
 * order, so a link that moved between rows moves back cleanly. `what` names the whole write
 * (an import of 142 rows) where `main`'s own description would name one row of it.
 */
export async function revertAll(ids: string[], main: string, what?: string): Promise<void> {
  const { data, error } = await createClient().rpc("undo_actions", { p_ids: ids, p_main: main });
  const out = data as { status?: string; kind?: string; action?: ActionRow; redo_ids?: string[] } | null;
  if (error || out?.status !== "done") {
    showToast({ text: out?.status === "conflict" ? "That entry changed since, so nothing was undone." : "Failed, so nothing was undone.", tone: "error" });
    return;
  }
  dataChanged();
  const text = out.action ? `${out.kind === "redo" ? "Redid" : "Undid"}: ${what ?? describeAction(out.action)}` : "Done";
  // Redo ids come back in the order undone; main was first, so it's last on the way back.
  const back = [...(out.redo_ids ?? [])].reverse();
  showToast({ text, action: back.length ? { label: "Redo", run: () => void revertAll(back, back[back.length - 1], what) } : undefined });
}
