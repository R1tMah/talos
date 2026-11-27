"use client";

import { useCallback, useEffect, useState } from "react";
import { logicalToday } from "@/lib/date";
import { resumeApi, type PurgeStatus } from "@/lib/resumeData";
import { buildResumesZip, fetchAll, resumesZipName, type ZipSource } from "@/lib/resumeZip";
import { useDataChanged } from "@/lib/undo";
import s from "./resume.module.css";

function saveBlob(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

type Download =
  | { kind: "idle" }
  | { kind: "empty" }
  | { kind: "working"; done: number; total: number }
  | { kind: "failed-list" }
  | { kind: "partial"; files: ZipSource[]; got: Map<string, Uint8Array>; failed: ZipSource[] }
  | { kind: "saved"; count: number };

/**
 * "Download all resumes": every resume PDF that isn't removed, zipped in the browser under
 * its saved name (no compression, PDFs already are), saved as
 * ritvik_mahapatra_resumes_MM_DD_YYYY.zip. A file that fails to download is named, with
 * Retry (only the failed ones) or Download the rest; nothing is skipped silently.
 */
export function DownloadAllResumes() {
  const [st, setSt] = useState<Download>({ kind: "idle" });

  const finish = (files: ZipSource[], got: Map<string, Uint8Array>) => {
    saveBlob(buildResumesZip(files, got), resumesZipName(logicalToday()));
    setSt({ kind: "saved", count: files.filter((f) => got.has(f.id)).length });
  };

  const run = async (files: ZipSource[], have?: Map<string, Uint8Array>) => {
    const out = await fetchAll(files, resumeApi.downloadPdf, (p) => setSt({ kind: "working", ...p }), have);
    if (out.failed.length) setSt({ kind: "partial", files, got: out.got, failed: out.failed });
    else finish(files, out.got);
  };

  const start = async () => {
    setSt({ kind: "working", done: 0, total: 0 });
    const files = await resumeApi.allPdfs();
    if (!files) return setSt({ kind: "failed-list" });
    if (!files.length) return setSt({ kind: "empty" });
    await run(files);
  };

  const working = st.kind === "working";
  return (
    <>
      <div className="card list">
        <button type="button" className="row" onClick={start} disabled={working}>
          <span className="row-label">Download all resumes</span>
          <span className="row-value num">
            {working ? (st.total ? `${st.done} of ${st.total}` : "Loading…") : "Zip"}
          </span>
        </button>
      </div>
      {st.kind === "empty" && <p className={s.note}>No resume PDFs saved yet.</p>}
      {st.kind === "saved" && (
        <p className={s.note}>
          Saved {st.count} {st.count === 1 ? "PDF" : "PDFs"} in one zip.
        </p>
      )}
      {st.kind === "failed-list" && (
        <p className={s.error} role="alert">
          Couldn&apos;t load the list of resumes.{" "}
          <button type="button" className="btn btn-sm" onClick={start}>
            Retry
          </button>
        </p>
      )}
      {st.kind === "partial" && (
        <div role="alert">
          <p className={s.error}>
            {st.failed.length} of {st.files.length} {st.files.length === 1 ? "file" : "files"} didn&apos;t download:{" "}
            {st.failed.map((f) => f.name).join(", ")}
          </p>
          <div className={s.actions}>
            <button type="button" className="btn btn-sm" onClick={() => run(st.files, st.got)}>
              Retry {st.failed.length === 1 ? "it" : "them"}
            </button>
            {st.got.size > 0 && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => finish(st.files, st.got)}>
                Download the other {st.got.size}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/** "2 removed resumes and 1 stray upload", for the confirm step. */
export function purgeWhat(p: Pick<PurgeStatus, "removed" | "leftover" | "orphans">): string {
  const parts: string[] = [];
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  if (p.removed) parts.push(plural(p.removed, "removed resume", "removed resumes"));
  if (p.leftover) parts.push(plural(p.leftover, "file left from an earlier purge", "files left from an earlier purge"));
  if (p.orphans) parts.push(plural(p.orphans, "stray upload no resume uses", "stray uploads no resume uses"));
  return parts.length <= 1 ? (parts[0] ?? "nothing") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

/**
 * "Purge removed files (N)": permanently deletes the PDFs of removed resumes, and stray
 * uploads no resume points at (over a day old). Asks first, naming what will go, since it
 * can't be undone: a purged resume can never be restored by Undo. The purge covers exactly
 * what the confirm step listed; a resume removed meanwhile waits for the next purge.
 */
export function PurgeRemovedResumes() {
  const [status, setStatus] = useState<PurgeStatus | null | "failed">(null);
  // The status the confirm step shows, read fresh when Purge is tapped; the purge is limited to it.
  const [confirming, setConfirming] = useState<PurgeStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  const load = useCallback(async () => {
    const st = await resumeApi.purgeStatus();
    setStatus(st ?? "failed");
    return st;
  }, []);
  useDataChanged(load);
  useEffect(() => {
    load();
  }, [load]);

  const ask = async () => {
    setMsg(null);
    setBusy(true);
    const st = await load();
    setBusy(false);
    if (st && st.files > 0) setConfirming(st);
  };

  const purge = async (confirmed: PurgeStatus) => {
    setBusy(true);
    setMsg(null);
    const res = await resumeApi.purge(confirmed);
    setBusy(false);
    setConfirming(null);
    const files = (n: number) => `${n} ${n === 1 ? "file" : "files"}`;
    if (res.status === "done") setMsg({ text: "Purged. Those files are gone for good." });
    else if (res.status === "partial") setMsg({ text: `${files(res.left)} couldn't be deleted yet. Purge again to retry.`, error: true });
    else {
      setMsg({
        text: res.left == null
          ? "Couldn't confirm whether the purge finished. Reload this page to see what's left."
          : res.left === 0
            ? "Purged. Those files are gone for good."
            : `Couldn't confirm the purge finished: ${files(res.left)} still to delete. Purge again to retry.`,
        error: res.left !== 0,
      });
    }
    await load();
  };

  const n = status && status !== "failed" ? status.files : null;
  return (
    <>
      <div className="card list">
        <button
          type="button"
          className="row"
          disabled={busy || n === 0 || status === null}
          onClick={() => (status === "failed" ? load() : ask())}
        >
          <span className="row-label" style={n ? { color: "var(--danger)" } : undefined}>
            Purge removed files{n != null ? ` (${n})` : ""}
          </span>
          <span className="row-value">{status === "failed" ? "Retry" : status === null ? "…" : n === 0 ? "None" : ""}</span>
        </button>
      </div>
      {confirming && (
        <div className={`card pad ${s.section}`} role="alertdialog" aria-label="Confirm purge">
          <p style={{ margin: 0 }}>
            Permanently delete the files of {purgeWhat(confirming)}? This can&apos;t be undone, and Undo won&apos;t bring them back.
          </p>
          <div className={s.actions}>
            <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => purge(confirming)}>
              {busy ? "Purging…" : "Purge"}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setConfirming(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {msg && (
        <p className={msg.error ? s.error : s.note} role={msg.error ? "alert" : undefined}>
          {msg.text}
        </p>
      )}
    </>
  );
}
