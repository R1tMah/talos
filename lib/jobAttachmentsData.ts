"use client";

// Job attachments: reads and writes for the Attachments section on a job's page, the
// paperclip counts on the list rows, and the purge in Resume › Files & prompt. Writes go
// through the database functions (20261208150000_job_attachments), which log an actions
// row, so each gets an Undo toast. Same shape as the resume files (lib/resumeData.ts).

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { Database, Json } from "./database.types";
import { attachmentPath, checkAttachment, classifyInfo, MAX_LINK_CHARS, normalizeLink } from "./jobAttachments";
import { sessionUserId } from "./sessionUserId";
import { purgeOutcome, type PurgeResult, type PurgeRow, type PurgeStatus, type ResumeOwner } from "./resumeData";
import { dataChanged, showToast, undo, useDataChanged } from "./undo";

type Row = Database["public"]["Tables"]["job_attachments"]["Row"];

/** Whose attachments: an application or a to-apply item. */
export type AttachmentOwner = ResumeOwner;

export interface JobAttachment {
  id: string;
  kind: "file" | "note" | "link";
  label: string;
  /** A note's text. */
  body: string | null;
  /** A link's address. */
  url: string | null;
  /** A file's place in the bucket. */
  path: string | null;
  /** A file's own name (its download name). */
  fileName: string | null;
  fileType: string | null;
  bytes: number | null;
  created: string;
}

const toAttachment = (r: Row): JobAttachment => ({
  id: r.id,
  kind: r.kind === "note" || r.kind === "link" ? r.kind : "file",
  label: r.label,
  body: r.body,
  url: r.url,
  path: r.file_path,
  fileName: r.file_name,
  fileType: r.file_type,
  bytes: r.file_bytes,
  created: r.created_at,
});

type Load<T> = { data: T | null; state: "loading" | "ready" | "failed"; reload: () => Promise<void> };

/**
 * An application's or to-apply item's attachments, newest first. The database decides what
 * belongs to which (list_job_attachments), following the item's link to its application
 * either way, so an attachment moved by applying, Undo or Redo stays listed.
 */
export function useJobAttachments({ kind, id }: AttachmentOwner): Load<JobAttachment[]> {
  const [data, setData] = useState<JobAttachment[] | null>(null);
  const [state, setState] = useState<Load<unknown>["state"]>("loading");

  const reload = useCallback(async () => {
    const { data: rows, error } = await createClient().rpc("list_job_attachments", {
      p_application_id: kind === "application" ? id : null,
      p_reminder_id: kind === "reminder" ? id : null,
    });
    if (error || !rows) return setState("failed");
    setData(rows.map(toAttachment));
    setState("ready");
  }, [kind, id]);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);

  return { data, state, reload };
}

export interface AttachmentCounts {
  applications: Record<string, number>;
  reminders: Record<string, number>;
}

/**
 * How many attachments each live application and open to-apply item has (only those with
 * any), for the paperclip on list rows. Null until loaded or when the read fails: the rows
 * then simply show no paperclip. `refresh` is any value that changes when the list reloads;
 * `enabled` false reads nothing.
 */
export function useAttachmentCounts(refresh?: unknown, enabled = true): AttachmentCounts | null {
  const [counts, setCounts] = useState<AttachmentCounts | null>(null);
  const reload = useCallback(async () => {
    if (!enabled) return;
    const { data, error } = await createClient().rpc("job_attachment_counts");
    const out = data as { applications?: Record<string, number>; reminders?: Record<string, number> } | null;
    if (error || !out) return;
    setCounts({ applications: out.applications ?? {}, reminders: out.reminders ?? {} });
  }, [enabled]);
  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload, refresh]);
  return counts;
}

export type AttachmentWrite = { status: "saved" } | { status: "not_found" } | { status: "invalid"; detail: string } | { status: "failed" };

function parse(res: { data: Json | null; error: unknown }, toast?: string): AttachmentWrite {
  const out = res.data as { status?: string; detail?: string; action_id?: string | null } | null;
  if (res.error || !out) return { status: "failed" };
  if (out.status === "saved") {
    const actionId = out.action_id;
    if (toast && actionId) showToast({ text: toast, action: { label: "Undo", run: () => undo(actionId) } });
    return { status: "saved" };
  }
  if (out.status === "not_found") return { status: "not_found" };
  if (out.status === "invalid") return { status: "invalid", detail: out.detail ?? "Invalid" };
  return { status: "failed" };
}

const ids = (owner: AttachmentOwner) => ({
  p_application_id: owner.kind === "application" ? owner.id : null,
  p_reminder_id: owner.kind === "reminder" ? owner.id : null,
});

export type UploadResult = { status: "saved" } | { status: "refused"; reason: string } | { status: "failed"; path: string | null };

export const attachmentsApi = {
  /**
   * Checks the file (type, at most 10 MB), uploads it to '<user_id>/<application_id or reminder_id>/<uuid>'
   * and records it under its own name. `uploaded` is a path from a previous try whose upload
   * worked but whose record didn't: Retry records it without uploading again.
   */
  attachFile: async (owner: AttachmentOwner, file: File, uploaded: string | null): Promise<UploadResult> => {
    const check = checkAttachment(file);
    if (!check.ok) return { status: "refused", reason: check.reason };
    const db = createClient();
    let path = uploaded;
    if (!path) {
      const userId = await sessionUserId(db);
      if (!userId) return { status: "failed", path: null };
      const next = attachmentPath(userId, owner.id, crypto.randomUUID());
      // As a Blob of the checked type: a File goes up with its own type in the multipart body,
      // and a phone's HEIC (no type) or a .pages file ("application/zip") would be refused.
      const up = await db.storage.from("job-attachments").upload(next, new Blob([file], { type: check.type }), {
        contentType: check.type,
        upsert: false,
        // Not kept in browser or CDN caches, so an opened link doesn't outlive its 60 seconds there.
        cacheControl: "0",
      });
      if (up.error) {
        // Storage refuses over-size and unknown types itself; say so plainly rather than "failed".
        const msg = `${up.error.message ?? ""}`;
        if (/size|too large|413/i.test(msg)) return { status: "refused", reason: `${file.name} is over 10 MB.` };
        if (/mime|type/i.test(msg)) return { status: "refused", reason: `${file.name} isn't a type that can be attached.` };
        return { status: "failed", path: null };
      }
      path = next;
    }
    const res = parse(
      await db.rpc("attach_job_file", { ...ids(owner), p_path: path, p_name: file.name }),
      `Saved: ${file.name}`,
    );
    if (res.status === "saved") return { status: "saved" };
    if (res.status === "invalid") return { status: "refused", reason: res.detail };
    return { status: "failed", path };
  },

  /** Whether an uploaded path is already recorded: "live", "removed" or "none". Null when the read fails. */
  pathState: async (path: string): Promise<"live" | "removed" | "none" | null> => {
    const { data, error } = await createClient().rpc("job_attachment_path_state", { p_path: path });
    return error || (data !== "live" && data !== "removed" && data !== "none") ? null : data;
  },

  /** A note or a link, from what was typed (classifyInfo decides which). */
  addInfo: async (owner: AttachmentOwner, text: string): Promise<AttachmentWrite> => {
    const info = classifyInfo(text);
    if (!info) return { status: "invalid", detail: "Type a note or paste a link." };
    if (info.kind === "link" && info.url.length > MAX_LINK_CHARS) return { status: "invalid", detail: "That link is over 8,000 characters." };
    return parse(
      await createClient().rpc("add_job_attachment", {
        ...ids(owner),
        p_kind: info.kind,
        p_text: info.kind === "link" ? info.url : info.body,
      }),
      info.kind === "link" ? "Saved: link" : "Saved: note",
    );
  },

  /**
   * Renames an item and, for a note or link, changes its text. Only what changed from what
   * the editor opened with is sent (null keeps it), so renaming here never writes back a
   * note's text that another device changed meanwhile. A link is normalized as when added.
   */
  update: async (item: JobAttachment, label: string, text: string | null): Promise<AttachmentWrite> => {
    const newLabel = label.trim() !== item.label ? label : null;
    let newText = item.kind !== "file" && text !== null && text !== (item.kind === "note" ? item.body : item.url) ? text : null;
    if (newText !== null && item.kind === "link") {
      const url = normalizeLink(newText);
      if (!url) return { status: "invalid", detail: "That isn't a web link." };
      if (url.length > MAX_LINK_CHARS) return { status: "invalid", detail: "That link is over 8,000 characters." };
      newText = url === item.url ? null : url;
    }
    if (newLabel === null && newText === null) return { status: "saved" };
    return parse(
      await createClient().rpc("update_job_attachment", { p_id: item.id, p_label: newLabel, p_text: newText }),
      `Saved: ${newLabel?.trim() || item.label}`,
    );
  },

  /** Soft delete; a file stays stored, so Undo brings it back. */
  remove: async (item: JobAttachment) =>
    parse(await createClient().rpc("remove_job_attachment", { p_id: item.id }), `Removed: ${item.label}`),

  /**
   * A link to the file that stops working after 60 seconds. With `downloadAs`, the link
   * downloads it under that name instead of opening it.
   */
  signedUrl: async (path: string, downloadAs?: string): Promise<string | null> => {
    const { data, error } = await createClient().storage.from("job-attachments").createSignedUrl(path, 60);
    if (error || !data) return null;
    if (!downloadAs) return data.signedUrl;
    // Set here rather than through the SDK's `download` option, which encodes the name twice
    // ("Résumé (Onsite).docx" would download as "R%C3%A9sum%C3%A9 %28Onsite%29.docx").
    const url = new URL(data.signedUrl);
    url.searchParams.set("download", downloadAs);
    return url.toString();
  },

  /** What "Purge removed attachments" would delete. Null when the read fails. */
  purgeStatus: async (): Promise<PurgeStatus | null> => {
    const { data, error } = await createClient().rpc("job_attachment_purge_status");
    const out = data as { removed?: number; rows?: PurgeRow[]; leftover?: number; orphans?: number; orphan_paths?: string[]; files?: number } | null;
    if (error || !out || typeof out.files !== "number") return null;
    return {
      removed: out.removed ?? 0, rows: out.rows ?? [], leftover: out.leftover ?? 0,
      orphans: out.orphans ?? 0, orphanPaths: out.orphan_paths ?? [], files: out.files,
    };
  },

  /**
   * Permanently deletes the files of the removed attachments and stray uploads in
   * `confirmed`, as resumeApi.purge does for resumes: the database marks the rows purged
   * and lists the files; Storage deletes them (allowed only for those); the outcome comes
   * from reading the status back.
   */
  purge: async (confirmed: Pick<PurgeStatus, "rows" | "orphanPaths">): Promise<PurgeResult> => {
    const db = createClient();
    const begun = await db.rpc("begin_job_attachment_purge", { p_rows: confirmed.rows as unknown as Json, p_orphans: confirmed.orphanPaths });
    const out = begun.data as { status?: string; paths?: string[]; skipped?: number } | null;
    const ok = !begun.error && !!out && (out.status === "saved" || out.status === "unchanged") && Array.isArray(out.paths);
    if (ok) {
      for (let i = 0; i < out.paths!.length; i += 100) {
        await db.storage.from("job-attachments").remove(out.paths!.slice(i, i + 100));
      }
    }
    dataChanged();
    return purgeOutcome(confirmed, ok ? { skipped: out!.skipped ?? 0 } : null, await attachmentsApi.purgeStatus());
  },
};
