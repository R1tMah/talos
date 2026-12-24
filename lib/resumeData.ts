"use client";

// Resume Studio, slice 1: reads and writes for job descriptions, resume PDFs, base
// resumes and the Copy as prompt wording. Writes go through the database functions,
// which log an actions row, so each gets an Undo toast. Errors carry ids and table
// names only, never a job description or resume text.

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import type { Database, Json } from "./database.types";
import { checkPdf, isSubstringSearch, pdfPath, STARTER_PROMPT } from "./resume";
import { pageAll } from "./pageAll";
import { sessionUserId } from "./sessionUserId";
import type { ZipSource } from "./resumeZip";
import { dataChanged, showToast, undo, useDataChanged } from "./undo";

type ResumeRow = Database["public"]["Tables"]["application_resumes"]["Row"];

export type ResumeWrite = { status: "saved" } | { status: "not_found" } | { status: "invalid"; detail: string } | { status: "failed" };

/** The application (or "to apply" reminder) a job description belongs to. */
export interface JobTarget {
  kind: "application" | "reminder";
  id: string;
  company: string;
  position: string;
  /** Applications: status and applied date. Reminders: null. */
  status: string | null;
  date: string | null;
  jobDescription: string;
  jobDescriptionUpdatedAt: string | null;
  /** The posting's link, or ''. */
  postingUrl: string;
  /** Applications: the resume name once typed when it was logged (no longer shown or asked for, but update_application overwrites it, so updates pass it back unchanged). Reminders: null. */
  resumeName: string | null;
  /** A reminder that's been applied: the application it became. */
  applicationId: string | null;
}

/** Whose resume files: an application or a to-apply item. */
export type ResumeOwner = Pick<JobTarget, "kind" | "id">;

export interface ResumeFile {
  id: string;
  name: string;
  path: string | null;
  bytes: number | null;
  created: string;
  hasTex: boolean;
}

export interface BaseResume {
  id: string;
  name: string;
  text: string;
}

const toFile = (r: Pick<ResumeRow, "id" | "pdf_name" | "pdf_path" | "pdf_bytes" | "created_at" | "tex_hash">): ResumeFile => ({
  id: r.id,
  name: r.pdf_name ?? (r.pdf_path ? "resume.pdf" : "LaTeX snapshot"),
  path: r.pdf_path,
  bytes: r.pdf_bytes,
  created: r.created_at,
  hasTex: r.tex_hash != null,
});

type Load<T> = { data: T | null; state: "loading" | "ready" | "missing" | "failed"; reload: () => Promise<void> };

/** One application or open reminder, with its job description. */
export function useJobTarget(kind: JobTarget["kind"], id: string): Load<JobTarget> {
  const [data, setData] = useState<JobTarget | null>(null);
  const [state, setState] = useState<Load<JobTarget>["state"]>("loading");

  const reload = useCallback(async () => {
    const db = createClient();
    if (kind === "application") {
      const { data: r, error } = await db.from("applications")
        .select("id, company, position, status, applied_date, resume_name, posting_url, job_description, job_description_updated_at")
        .eq("id", id).is("deleted_at", null).maybeSingle();
      if (error) return setState("failed");
      if (!r) return setState("missing");
      setData({
        kind, id: r.id, company: r.company, position: r.position, status: r.status, date: r.applied_date,
        jobDescription: r.job_description ?? "", jobDescriptionUpdatedAt: r.job_description_updated_at, applicationId: r.id,
        postingUrl: r.posting_url ?? "", resumeName: r.resume_name,
      });
    } else {
      const { data: r, error } = await db.from("application_reminders")
        // Named foreign key: application_resumes links the two tables as well.
        .select("id, company, position, noted_date, deleted_at, application_id, posting_url, job_description, job_description_updated_at, applications!application_reminders_application_id_fkey(deleted_at)")
        .eq("id", id).maybeSingle();
      if (error) return setState("failed");
      const app = r?.applications as { deleted_at: string | null } | null;
      // A removed to-apply row that was applied is still its opportunity's ID (contract §4): its
      // old links go to the application, so only a removed row with no live application is gone.
      if (!r || (r.deleted_at && !(app && !app.deleted_at))) return setState("missing");
      setData({
        kind, id: r.id, company: r.company, position: r.position, status: null, date: r.noted_date,
        jobDescription: r.job_description ?? "", jobDescriptionUpdatedAt: r.job_description_updated_at,
        postingUrl: r.posting_url ?? "", resumeName: null,
        applicationId: r.application_id && app && !app.deleted_at ? r.application_id : null,
      });
    }
    setState("ready");
  }, [kind, id]);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);

  return { data, state, reload };
}

/**
 * An application's or to-apply item's saved resumes, newest first. The database decides what
 * belongs to which (list_resume_files), following the item's link to its application either
 * way, so a file moved by applying, Undo or Redo stays listed.
 */
export function useResumeFiles({ kind, id }: ResumeOwner): Load<ResumeFile[]> {
  const [data, setData] = useState<ResumeFile[] | null>(null);
  const [state, setState] = useState<Load<ResumeFile[]>["state"]>("loading");

  const reload = useCallback(async () => {
    const { data: rows, error } = await createClient().rpc("list_resume_files", {
      p_application_id: kind === "application" ? id : null,
      p_reminder_id: kind === "reminder" ? id : null,
    });
    if (error || !rows) return setState("failed");
    setData(rows.map(toFile));
    setState("ready");
  }, [kind, id]);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);

  return { data, state, reload };
}

/** The base resumes (SWE, AI/ML) and the prompt wording, for Copy as prompt and Settings. */
export function usePromptSources(): Load<{ prompt: string; custom: boolean; bases: BaseResume[] }> {
  const [data, setData] = useState<{ prompt: string; custom: boolean; bases: BaseResume[] } | null>(null);
  const [state, setState] = useState<Load<unknown>["state"]>("loading");

  const reload = useCallback(async () => {
    const db = createClient();
    const [s, t] = await Promise.all([
      db.from("settings").select("resume_prompt").eq("id", 1).single(),
      db.from("resume_templates").select("id, name, base_text").is("deleted_at", null).order("created_at").order("name"),
    ]);
    if (s.error || t.error) return setState("failed");
    setData({
      prompt: s.data.resume_prompt ?? STARTER_PROMPT,
      custom: s.data.resume_prompt != null,
      bases: t.data.map((r) => ({ id: r.id, name: r.name, text: r.base_text ?? "" })),
    });
    setState("ready");
  }, []);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);

  return { data, state, reload };
}

/** Shows "<text> · Undo" for a write that logged an action. */
function announce(text: string, actionId: string | null | undefined) {
  if (!actionId) return;
  showToast({ text, action: { label: "Undo", run: () => undo(actionId) } });
}

function parse(res: { data: Json | null; error: unknown }, toast?: string): ResumeWrite {
  const out = res.data as { status?: string; detail?: string; action_id?: string | null } | null;
  if (res.error || !out) return { status: "failed" };
  if (out.status === "saved") {
    if (toast) announce(toast, out.action_id);
    return { status: "saved" };
  }
  if (out.status === "unchanged") return { status: "saved" };
  if (out.status === "not_found") return { status: "not_found" };
  if (out.status === "invalid") return { status: "invalid", detail: out.detail ?? "Invalid" };
  return { status: "failed" };
}

export interface SearchHit {
  applicationId: string;
  company: string;
  position: string;
  date: string;
  snippet: string;
}

export type SearchResult = { status: "ok"; total: number; matches: number; hits: SearchHit[] } | { status: "failed" };

/** The first bytes of a file, for the "%PDF" check. */
async function headOf(file: Blob): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(0, 8).arrayBuffer());
}

export interface PurgeStatus {
  /**
   * Removed rows not yet purged, each with its version: what the confirm step offers. A
   * purge takes only rows still removed at that same version.
   */
  removed: number;
  rows: PurgeRow[];
  /** Purged rows whose file an earlier purge couldn't delete (already confirmed). */
  leftover: number;
  /** Stray uploads no row references, over a day old, and their paths. */
  orphans: number;
  orphanPaths: string[];
  /** How many files a purge would delete. */
  files: number;
}

export interface PurgeRow {
  id: string;
  /** The row's version when the confirm step showed it (resume_row_version: it moves on every change). */
  version: number;
}

/**
 * How a purge ended. `left` (files still to delete, null if that read failed) comes from
 * reading the status back afterwards, never from a response that may have been lost.
 * `skipped` (from the purge's own response, null if it was lost) counts what the owner
 * confirmed but that had changed since (restored, removed again, already purged from
 * another tab, or an upload since attached), so this purge left it alone.
 */
export type PurgeResult =
  | { status: "done"; left: 0; skipped: number }
  | { status: "partial"; left: number; skipped: number }
  | { status: "unknown"; left: number | null; skipped: null };

/**
 * What's left of a purge the owner confirmed, from the status read back after it: purged
 * rows whose file is still stored, confirmed stray uploads still there, and (if the purge's
 * response was lost) confirmed removals still unpurged. Anything removed since the confirm
 * step doesn't count; it waits for its own purge.
 */
export function purgeOutcome(
  confirmed: Pick<PurgeStatus, "rows" | "orphanPaths">,
  begun: { skipped: number } | null,
  after: PurgeStatus | null,
): PurgeResult {
  if (!after) return { status: "unknown", left: null, skipped: null };
  const orphans = after.orphanPaths.filter((p) => confirmed.orphanPaths.includes(p)).length;
  const same = (a: PurgeRow, b: PurgeRow) => a.id === b.id && a.version === b.version;
  const unmarked = after.rows.filter((r) => confirmed.rows.some((c) => same(c, r))).length;
  const left = after.leftover + orphans + unmarked;
  if (!begun) return { status: "unknown", left, skipped: null };
  return left === 0 ? { status: "done", left: 0, skipped: begun.skipped } : { status: "partial", left, skipped: begun.skipped };
}

/** "2 removed resumes and 1 stray upload no resume uses", for the confirm step. */
export function purgeWhat(p: Pick<PurgeStatus, "removed" | "leftover" | "orphans">): string {
  const parts: string[] = [];
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  if (p.removed) parts.push(plural(p.removed, "removed resume", "removed resumes"));
  if (p.leftover) parts.push(plural(p.leftover, "file left from an earlier purge", "files left from an earlier purge"));
  if (p.orphans) parts.push(plural(p.orphans, "stray upload no resume uses", "stray uploads no resume uses"));
  return parts.length <= 1 ? (parts[0] ?? "nothing") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

/** What to tell the owner after a purge. Never says a file is gone unless it is. */
export function purgeMessage(res: PurgeResult): { text: string; error?: boolean } {
  const files = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;
  const kept = res.skipped
    ? ` ${files(res.skipped)} you confirmed had changed since the list was shown (restored, removed again, attached, or purged from another tab), so this purge didn't mark ${res.skipped === 1 ? "it" : "them"}.`
    : "";
  if (res.status === "done") return res.skipped ? { text: `Purged the rest.${kept}` } : { text: "Purged. Those files are gone for good." };
  if (res.status === "partial") return { text: `${files(res.left)} still waiting to be deleted (from this purge or another one). Purge again to retry.${kept}`, error: true };
  if (res.left == null) return { text: "Couldn't confirm whether the purge finished. Reload this page to see what's left.", error: true };
  if (res.left === 0) return { text: "Nothing you confirmed is left to delete." };
  return { text: `Couldn't confirm the purge finished: ${files(res.left)} still waiting to be deleted. Purge again to retry.`, error: true };
}

export type UploadResult = { status: "saved" } | { status: "refused"; reason: string } | { status: "failed"; path: string | null };

export const resumeApi = {
  /** Saved exactly as typed; '' clears it. */
  setJobDescription: async (target: Pick<JobTarget, "kind" | "id" | "company">, text: string) =>
    parse(
      target.kind === "application"
        ? await createClient().rpc("set_job_description", { p_application_id: target.id, p_text: text })
        : await createClient().rpc("set_reminder_job_description", { p_reminder_id: target.id, p_text: text }),
      text.trim() ? `Saved: ${target.company} job description` : `Cleared: ${target.company} job description`,
    ),

  /**
   * Checks the file (PDF by type and by its first bytes, at most 5 MB), uploads it to
   * '<user_id>/<application_id or reminder_id>/<uuid>.pdf' and records it. The database names it
   * (ritvik_mahapatra_resume_MM_DD_YYYY_<company>.pdf); the file's own name isn't kept.
   * `uploaded` is a path from a previous try whose upload worked but whose record didn't:
   * Retry records it without uploading again.
   */
  attachPdf: async (owner: Pick<ResumeOwner, "kind" | "id">, file: File, uploaded: string | null): Promise<UploadResult> => {
    const check = checkPdf(file, await headOf(file));
    if (!check.ok) return { status: "refused", reason: check.reason };
    const db = createClient();
    let path = uploaded;
    if (!path) {
      const userId = await sessionUserId(db);
      if (!userId) return { status: "failed", path: null };
      const next = pdfPath(userId, owner.id, crypto.randomUUID());
      const up = await db.storage.from("resumes").upload(next, file, {
        contentType: "application/pdf",
        upsert: false,
        // Not kept in browser or CDN caches, so an opened link doesn't outlive its 60 seconds there.
        cacheControl: "0",
      });
      if (up.error) return { status: "failed", path: null };
      path = next;
    }
    const raw = await db.rpc("attach_resume_pdf", {
      p_application_id: owner.kind === "application" ? owner.id : null,
      p_reminder_id: owner.kind === "reminder" ? owner.id : null,
      p_path: path,
    });
    const named = (raw.data as { row?: { pdf_name?: string | null } } | null)?.row?.pdf_name;
    const res = parse(raw, `Saved: resume ${named ?? "PDF"}`);
    if (res.status === "saved") return { status: "saved" };
    if (res.status === "invalid") return { status: "refused", reason: res.detail };
    return { status: "failed", path };
  },

  /**
   * Whether an uploaded path is already recorded (resume_path_state): "live", "removed"
   * (attached, then removed), or "none". Null when the read fails.
   */
  pathState: async (path: string): Promise<"live" | "removed" | "none" | null> => {
    const { data, error } = await createClient().rpc("resume_path_state", { p_path: path });
    return error || (data !== "live" && data !== "removed" && data !== "none") ? null : data;
  },

  /** Soft delete; the file stays, so Undo brings it back. */
  removeFile: async (file: ResumeFile) =>
    parse(await createClient().rpc("remove_resume_file", { p_id: file.id }), `Removed: resume ${file.name}`),

  /**
   * A link to the PDF that stops working after 60 seconds. With `downloadAs`, the link
   * downloads the file under that name instead of opening it.
   */
  signedUrl: async (path: string, downloadAs?: string): Promise<string | null> => {
    const { data, error } = await createClient().storage.from("resumes")
      .createSignedUrl(path, 60, downloadAs ? { download: downloadAs } : undefined);
    return error || !data ? null : data.signedUrl;
  },

  /**
   * Every resume PDF that isn't removed, oldest first, for "Download all resumes".
   * Null when the read fails.
   */
  allPdfs: async (): Promise<ZipSource[] | null> => {
    // The database decides what counts (list_resume_pdfs), as list_resume_files does per page.
    // Read in pages: one request returns at most 1,000 rows, and the zip must have them all.
    const db = createClient();
    const data = await pageAll(
      (after, size) => {
        const q = db.rpc("list_resume_pdfs").order("id").limit(size);
        return after ? q.gt("id", after) : q;
      },
      (r) => r.id,
    );
    if (!data) return null;
    return data
      .filter((r) => r.pdf_path)
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
      .map((r) => ({ id: r.id, name: r.pdf_name ?? `resume_${r.id}.pdf`, path: r.pdf_path!, created: r.created_at }));
  },

  /** One PDF's bytes, through the owner-only Storage read. Null when it fails. */
  downloadPdf: async (path: string): Promise<Uint8Array | null> => {
    const { data, error } = await createClient().storage.from("resumes").download(path);
    if (error || !data) return null;
    return new Uint8Array(await data.arrayBuffer());
  },

  /** What "Purge removed files" would delete. Null when the read fails. */
  purgeStatus: async (): Promise<PurgeStatus | null> => {
    const { data, error } = await createClient().rpc("resume_purge_status");
    const out = data as { removed?: number; rows?: PurgeRow[]; leftover?: number; orphans?: number; orphan_paths?: string[]; files?: number } | null;
    if (error || !out || typeof out.files !== "number") return null;
    return {
      removed: out.removed ?? 0, rows: out.rows ?? [], leftover: out.leftover ?? 0,
      orphans: out.orphans ?? 0, orphanPaths: out.orphan_paths ?? [], files: out.files,
    };
  },

  /**
   * Permanently deletes the removed resume files and stray uploads in `confirmed` (the
   * status the confirm step showed; anything removed since isn't touched). The database
   * marks those rows purged (so Undo can never restore them) and lists the files to
   * delete; Storage then deletes them, allowed only for purged rows and old orphans. The
   * outcome comes from reading the status back, so a lost response is never reported as
   * done or as "nothing deleted".
   */
  purge: async (confirmed: Pick<PurgeStatus, "rows" | "orphanPaths">): Promise<PurgeResult> => {
    const db = createClient();
    const begun = await db.rpc("begin_resume_purge", { p_rows: confirmed.rows as unknown as Json, p_orphans: confirmed.orphanPaths });
    const out = begun.data as { status?: string; paths?: string[]; skipped?: number } | null;
    const ok = !begun.error && !!out && (out.status === "saved" || out.status === "unchanged") && Array.isArray(out.paths);
    if (ok) {
      for (let i = 0; i < out.paths!.length; i += 100) {
        // Errors show up in the status read below as files still to delete.
        await db.storage.from("resumes").remove(out.paths!.slice(i, i + 100));
      }
    }
    dataChanged();
    return purgeOutcome(confirmed, ok ? { skipped: out!.skipped ?? 0 } : null, await resumeApi.purgeStatus());
  },

  setBaseText: async (base: BaseResume, text: string) =>
    parse(await createClient().rpc("set_template_base_text", { p_id: base.id, p_text: text }), `Saved: ${base.name} base resume`),

  /**
   * '' goes back to the starter wording. Settings rows aren't in the actions-based Undo,
   * so the toast's Undo writes back the wording this save replaced, as the database
   * reported it (not what an open editor last saw).
   */
  setPrompt: async (text: string): Promise<ResumeWrite> => {
    const raw = await createClient().rpc("set_resume_prompt", { p_text: text });
    const res = parse(raw);
    const previous = (raw.data as { previous?: string } | null)?.previous;
    if (res.status === "saved" && typeof previous === "string") {
      showToast({
        text: "Saved: prompt wording",
        action: {
          label: "Undo",
          run: async () => {
            // Only if the wording is still what this save wrote; a later save wins.
            const raw2 = await createClient().rpc("set_resume_prompt", { p_text: previous, p_if_current: text });
            const conflict = (raw2.data as { status?: string } | null)?.status === "conflict";
            const back = parse(raw2);
            dataChanged();
            showToast(
              conflict
                ? { text: "The wording changed since, so it wasn't undone.", tone: "error" }
                : back.status === "saved" ? { text: "Undid: prompt wording" } : { text: "Failed", tone: "error" },
            );
          },
        },
      });
    }
    return res;
  },

  search: async (q: string): Promise<SearchResult> => {
    const { data, error } = await createClient().rpc("search_job_descriptions", { p_q: q, p_substring: isSubstringSearch(q) });
    const out = data as { total?: number; matches?: number; results?: Record<string, string>[] } | null;
    if (error || !out || !Array.isArray(out.results)) return { status: "failed" };
    return {
      status: "ok",
      total: out.total ?? 0,
      matches: out.matches ?? 0,
      hits: out.results.map((r) => ({
        applicationId: r.application_id, company: r.company, position: r.position, date: r.applied_date, snippet: r.snippet ?? "",
      })),
    };
  },
};

/** Remembers which base resume Copy as prompt last used, on this device. */
const BASE_KEY = "talos.resumeBase";
export function lastBase(): string | null {
  try {
    return localStorage.getItem(BASE_KEY);
  } catch {
    return null;
  }
}
export function rememberBase(name: string) {
  try {
    localStorage.setItem(BASE_KEY, name);
  } catch {}
}
