"use client";

import { useRef, useState } from "react";
import { Disclosure } from "@/components/Disclosure";
import { IconFile, IconX } from "@/components/Icons";
import { fmtDay, toISO } from "@/lib/date";
import { fmtBytes, reuseUpload } from "@/lib/resume";
import { resumeApi, useResumeFiles, type ResumeFile, type ResumeOwner } from "@/lib/resumeData";
import { useLegacyResumeCopies } from "@/lib/useLegacyResumeCopies";
import { AddPdfToDocuments } from "./AddPdfToDocuments";
import { TexView } from "./TexView";
import s from "./resume.module.css";

/**
 * Opens a PDF through a signed link that expires in 60 seconds. The tab is opened during
 * the tap (before the link is fetched) so mobile Safari doesn't block it as a popup.
 */
async function openFile(file: ResumeFile): Promise<boolean> {
  if (!file.path) return false;
  const tab = window.open("", "_blank");
  const url = await resumeApi.signedUrl(file.path);
  if (!url) {
    tab?.close();
    return false;
  }
  if (tab) {
    tab.opener = null;
    tab.location.href = url;
  } else {
    window.location.assign(url);
  }
  return true;
}

/** Downloads a PDF under its saved name, through a 60-second signed link. */
async function downloadFile(file: ResumeFile): Promise<boolean> {
  if (!file.path) return false;
  const url = await resumeApi.signedUrl(file.path, file.name);
  if (!url) return false;
  window.location.assign(url);
  return true;
}

/**
 * The Resume row: what was saved for this application or to-apply item, newest first, each
 * with its name and date. "Attach PDF" takes a PDF up to 5 MB and names it
 * ritvik_mahapatra_resume_MM_DD_YYYY_<company>.pdf. A failed upload keeps the chosen file
 * and offers Retry. `readOnly` hides attach and remove (the callback screen). `folded` puts it in a
 * Disclosure (the job page), closed while empty, with the count on its closed row.
 */
export function ResumeFilesSection({ owner, readOnly = false, folded = false }: { owner: ResumeOwner; readOnly?: boolean; folded?: boolean }) {
  const { data, state, reload } = useResumeFiles(owner);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The chosen file after a failed upload, and the path if the upload itself worked.
  // `at`: when that upload was made. Retry reuses it only for an hour (reuseUpload), well
  // before a purge may take an unattached upload as a stray one (over a day old).
  const [pending, setPending] = useState<{ file: File; uploaded: string | null; at: number } | null>(null);
  const [viewing, setViewing] = useState<ResumeFile | null>(null);
  const copies = useLegacyResumeCopies();

  // Retry. An upload over an hour old isn't reused (reuseUpload); but if its attach did go
  // through (only the response was lost), it's recorded already, live or since removed, and
  // uploading again would attach the same PDF twice. Re-upload only when it isn't.
  const retry = async (p: { file: File; uploaded: string | null; at: number }) => {
    const reuse = reuseUpload(p.uploaded, p.at, Date.now());
    if (p.uploaded && !reuse) {
      setBusy(true);
      const state = await resumeApi.pathState(p.uploaded);
      setBusy(false);
      if (state === null) return setError("Upload failed.");
      if (state !== "none") {
        setPending(null);
        setError(state === "removed" ? "That file was saved, then removed." : null);
        return reload();
      }
    }
    return attach(p.file, reuse);
  };

  const attach = async (file: File, uploaded: string | null) => {
    setBusy(true);
    setError(null);
    const res = await resumeApi.attachPdf(owner, file, uploaded);
    setBusy(false);
    if (res.status === "saved") {
      setPending(null);
      await reload();
    } else if (res.status === "refused") {
      setPending(null);
      setError(res.reason);
    } else {
      setPending({ file, uploaded: res.path, at: uploaded && pending?.uploaded === uploaded ? pending.at : Date.now() });
      setError("Upload failed.");
    }
  };

  const open = async (f: ResumeFile) => {
    setError(null);
    if (!(await openFile(f))) setError("Couldn't open that file.");
  };

  const download = async (f: ResumeFile) => {
    setError(null);
    if (!(await downloadFile(f))) setError("Couldn't download that file.");
  };

  const remove = async (f: ResumeFile) => {
    setError(null);
    const res = await resumeApi.removeFile(f);
    if (res.status !== "saved") setError("Failed");
    await reload();
  };

  if (viewing) return <TexView id={viewing.id} name={viewing.name} onClose={() => setViewing(null)} />;

  const attachControls = !readOnly && (
    <>
      <button type="button" className="btn btn-sm" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? "Uploading…" : "Attach PDF"}
      </button>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = ""; // choosing the same file again still fires
          if (f) attach(f, null);
        }}
      />
    </>
  );

  const files =
    state === "failed" && !data ? (
      <p className={s.error} role="alert">
        Failed to load.{" "}
        <button type="button" className="btn btn-sm" onClick={reload}>
          Retry
        </button>
      </p>
    ) : !data ? (
      <p className={s.note}>Loading…</p>
    ) : data.length === 0 ? (
      <p className={s.note}>{readOnly ? (folded ? "Attach it on the application." : "No resume saved.") : folded ? "Nothing saved. Attach the PDF you sent." : "No resume saved yet. Attach the PDF you sent."}</p>
    ) : (
      <div>
        {data.map((f) => (
          <div key={f.id} className={s.fileRow}>
            <button type="button" className={s.fileOpen} onClick={() => open(f)} disabled={!f.path} aria-label={`Open ${f.name}`}>
              <span className={s.fileName}>{f.name}</span>
              <span className={s.meta}>
                {fmtDay(toISO(new Date(f.created)))}
                {f.bytes != null && ` · ${fmtBytes(f.bytes)}`}
              </span>
            </button>
            {f.hasTex && (
              <button type="button" className="btn btn-ghost btn-sm" aria-label={`View .tex of ${f.name}`} onClick={() => setViewing(f)}>
                View .tex
              </button>
            )}
            {f.path && (
              <button type="button" className="btn btn-ghost btn-sm" aria-label={`Download ${f.name}`} onClick={() => download(f)}>
                Download
              </button>
            )}
            {!readOnly && f.path && copies.byId?.get(f.id) && (
              copies.byId.get(f.id)!.copiedVersionId ? (
                <span className="tag tag-outline">In Documents</span>
              ) : (
                <AddPdfToDocuments owner={owner} file={copies.byId.get(f.id)!} onDone={copies.reload} />
              )
            )}
            {!readOnly && (
              <button type="button" className="icon-btn" aria-label={`Remove ${f.name}`} onClick={() => remove(f)}>
                <IconX size={16} />
              </button>
            )}
          </div>
        ))}
      </div>
    );

  const errors = error && (
    <div className={s.actions}>
      <p className={s.error} role="alert">
        {error}
      </p>
      {pending && (
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => retry(pending)}>
          Retry {pending.file.name}
        </button>
      )}
    </div>
  );

  if (folded) {
    const summary = data ? (data.length ? `${data.length} saved` : "None saved") : state === "failed" ? "Couldn’t load" : "Loading…";
    // Opens itself once files load (or an upload fails) so they're one glance away; empty, it stays a closed row.
    return (
      <Disclosure icon={<IconFile size={18} />} title="Resume files" summary={summary} open={!!data?.length || !!error}>
        {files}
        {errors}
        {attachControls && (
          <div className={s.actions}>
            {attachControls}
            <span className={s.meta}>PDF, up to 5 MB</span>
          </div>
        )}
      </Disclosure>
    );
  }

  return (
    <section className={`card pad ${s.section}`} aria-label="Resume">
      <div className={s.head}>
        <span className="label">Resume</span>
        {attachControls}
      </div>
      {files}
      {errors}
    </section>
  );
}
