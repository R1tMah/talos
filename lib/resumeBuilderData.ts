"use client";

// Resume Studio, slice 3: the builder's server writes and reads. Copy LaTeX's snapshot is the
// only write the builder makes (besides Save to bank and Use current resume as base, which go
// through lib/resumeBankData). Errors carry ids only, never a bullet or the .tex.

import { createClient } from "@/utils/supabase/client";
import type { Json } from "./database.types";
import type { BankBulletRow } from "./resumeBank";
import type { DraftOwner, JobOwner, StoredDraft } from "./resumeBuilder";
import { carryDrafts, draftKey, pickKey, readStoredDraft } from "./resumeBuilder";
import { texHash, type Selection } from "./resumeTex/index";

export type SnapshotResult = { status: "saved"; actionId: string | null } | { status: "exists" } | { status: "invalid"; detail: string } | { status: "failed" };

/**
 * Saves what Copy LaTeX copied: the exact tex, its SHA-256 (the database checks it), the frozen
 * selection and the template. The same tex already saved for this item comes back 'exists'.
 */
export async function saveSnapshot(owner: JobOwner, templateId: string | null, selection: Selection, tex: string): Promise<SnapshotResult> {
  const hash = await texHash(tex);
  const { data, error } = await createClient().rpc("save_resume_snapshot", {
    p_application_id: owner.kind === "application" ? owner.id : null,
    p_reminder_id: owner.kind === "reminder" ? owner.id : null,
    p_template_id: templateId,
    p_selection: selection as unknown as Json,
    p_tex: tex,
    p_tex_hash: hash,
  });
  const out = data as { status?: string; detail?: string; action_id?: string | null } | null;
  if (error || !out) return { status: "failed" };
  if (out.status === "saved") return { status: "saved", actionId: out.action_id ?? null };
  if (out.status === "exists") return { status: "exists" };
  if (out.status === "invalid") return { status: "invalid", detail: out.detail ?? "Invalid" };
  return { status: "failed" };
}

/** One live bank bullet, read fresh (for Save to bank's 'exists'). */
export async function bankBullet(id: string): Promise<BankBulletRow | null> {
  const { data, error } = await createClient()
    .from("resume_bullets").select("id, entry_id, body, format, tags, source, created_at").eq("id", id).is("deleted_at", null).maybeSingle();
  return error ? null : data;
}

/** A saved snapshot's .tex, for View .tex. Null when it can't be read. */
export async function snapshotTex(id: string): Promise<string | null> {
  const { data, error } = await createClient().from("application_resumes").select("tex").eq("id", id).maybeSingle();
  if (error || !data) return null;
  return data.tex ?? null;
}

// ---- The working draft, on this device ---------------------------------------------------------
// Every access is wrapped: storage can be missing or throw (private windows, blocked site
// data), and the builder still works, starting from the base each time.

export function loadDraft(owner: DraftOwner, templateId: string): StoredDraft | null {
  try {
    return readStoredDraft(localStorage.getItem(draftKey(owner, templateId)), templateId);
  } catch {
    return null;
  }
}

export function storeDraft(owner: DraftOwner, d: StoredDraft): boolean {
  try {
    localStorage.setItem(draftKey(owner, d.draft.templateId), JSON.stringify(d));
    return true;
  } catch {
    return false;
  }
}

/**
 * The Base section only: drops its stored draft for a template once the draft is exactly the
 * saved base, so a later visit rebuilds it from the saved base and the bank as they are then
 * (after an Undo, or a bank edit) instead of showing an old copy as unsaved changes.
 */
export function forgetBaseDraft(templateId: string): void {
  try {
    localStorage.removeItem(draftKey({ kind: "base" }, templateId));
  } catch {}
}

/** The base last picked in this item's builder. */
export function lastPick(owner: DraftOwner): string | null {
  try {
    return localStorage.getItem(pickKey(owner));
  } catch {
    return null;
  }
}

export function rememberPick(owner: DraftOwner, templateId: string) {
  try {
    localStorage.setItem(pickKey(owner), templateId);
  } catch {}
}

/**
 * Before an application's builder opens: drafts made on the to-apply items it came from carry
 * over (Mark applied moved their files the same way). Reads only the items' ids.
 */
export async function carryReminderDrafts(applicationId: string): Promise<void> {
  const { data, error } = await createClient().from("application_reminders").select("id").eq("application_id", applicationId);
  if (error || !data?.length) return;
  try {
    carryDrafts(localStorage, data.map((r) => ({ kind: "reminder" as const, id: r.id })), { kind: "application", id: applicationId });
  } catch {}
}
