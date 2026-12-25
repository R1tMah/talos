"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Disclosure } from "@/components/Disclosure";
import { IconPaperclip, IconPlus, IconX } from "@/components/Icons";
import { fmtDay, toISO } from "@/lib/date";
import { attachmentsSummary } from "@/lib/jobFolds/attachmentsSummary";
import { ATTACHMENT_ACCEPT, attachmentPurgeWhat, linkHost, opensInBrowser, typeWord } from "@/lib/jobAttachments";
import { attachmentsApi, useJobAttachments, type AttachmentOwner, type JobAttachment } from "@/lib/jobAttachmentsData";
import { fmtBytes, reuseUpload } from "@/lib/resume";
import { purgeMessage, type PurgeStatus } from "@/lib/resumeData";
import { useDataChanged } from "@/lib/undo";
import s from "./resume.module.css";

/**
 * Opens a file through a signed link that expires in 60 seconds: in a new tab when the
 * browser shows that type, otherwise as a download under its own name. The tab is opened
 * during the tap (before the link is fetched) so mobile Safari doesn't block it as a popup.
 */
async function openFile(a: JobAttachment): Promise<boolean> {
  if (!a.path) return false;
  if (!opensInBrowser(a.fileType)) {
    const url = await attachmentsApi.signedUrl(a.path, a.fileName ?? a.label);
    if (!url) return false;
    window.location.assign(url);
    return true;
  }
  const tab = window.open("", "_blank");
  const url = await attachmentsApi.signedUrl(a.path);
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

type Pending = { file: File; uploaded: string | null; at: number };

/** The second line of a row: what it is and when it was added. */
function meta(a: JobAttachment): string {
  const day = fmtDay(toISO(new Date(a.created)));
  if (a.kind === "link") return `${a.url ? linkHost(a.url) : "Link"} · ${day}`;
  if (a.kind === "note") return `Note · ${day}`;
  return [typeWord(a.fileType), a.bytes != null ? fmtBytes(a.bytes) : "", day].filter(Boolean).join(" · ");
}

/** One item, editable in place: its name, and a note's text or a link's address. */
function EditItem({ item: current, onDone }: { item: JobAttachment; onDone: () => void }) {
  // What the editor opened with, kept as is: a reload meanwhile (an Undo, another device) must
  // not make untouched fields look changed, or Save would write the old draft back over it.
  const [item] = useState(current);
  const [label, setLabel] = useState(item.label);
  const [text, setText] = useState(item.kind === "note" ? (item.body ?? "") : item.kind === "link" ? (item.url ?? "") : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    const res = await attachmentsApi.update(item, label, item.kind === "file" ? null : text);
    setBusy(false);
    if (res.status === "saved") return onDone();
    setError(res.status === "invalid" ? res.detail : res.status === "not_found" ? "It was removed." : "Failed");
  };

  return (
    <form className={s.attachEdit} onSubmit={(e) => (e.preventDefault(), save())}>
      <input className="input" aria-label="Name" value={label} maxLength={200} onChange={(e) => setLabel(e.target.value)} autoFocus />
      {item.kind === "note" && (
        <textarea className="input" aria-label="Note" rows={4} value={text} maxLength={20000} onChange={(e) => setText(e.target.value)} />
      )}
      {item.kind === "link" && (
        <input className="input" aria-label="Link" type="text" inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
      )}
      <div className={s.actions}>
        <button type="submit" className="btn btn-sm" disabled={busy || !label.trim()}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={onDone}>
          Cancel
        </button>
        {error && (
          <span className={s.error} role="alert">
            {error}
          </span>
        )}
      </div>
    </form>
  );
}

/**
 * The Attachments section of a job's page: anything else kept with this application or
 * to-apply item. "Add file" takes one or more files (PDF, images incl. HEIC, Word, Pages,
 * RTF, text; up to 10 MB each), and files dropped on the section are added too. "Note or
 * link" takes a pasted link or a typed note. Tap an item to open it; Edit renames it; X
 * removes it with Undo. A failed upload keeps the chosen file and offers Retry. `readOnly`
 * hides adding, editing and removing (the callback screen). `folded` puts it in a Disclosure
 * (the job page) with the counts on its closed row; dropping files on the closed row adds them too.
 */
export function JobAttachmentsSection({ owner, readOnly = false, folded = false }: { owner: AttachmentOwner; readOnly?: boolean; folded?: boolean }) {
  const { data, state, reload } = useJobAttachments(owner);
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  // Files whose upload or record failed, each with the path if the upload itself worked.
  // `at`: when that upload was made. Retry reuses it only for an hour (reuseUpload), well
  // before a purge may take an unattached upload as a stray one (over a day old).
  const [pending, setPending] = useState<Pending[]>([]);
  const [composing, setComposing] = useState(false);
  const [info, setInfo] = useState("");
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  /** Uploads each file in turn; returns the messages and the files to retry. */
  const upload = async (items: Pending[]) => {
    setErrors([]);
    setUploading({ done: 0, total: items.length });
    const failed: Pending[] = [];
    const msgs: string[] = [];
    for (const [i, p] of items.entries()) {
      // A stale upload isn't reused; if its record went through (only the response was lost),
      // it's attached already, live or since removed, so don't attach the same file twice.
      const reuse = reuseUpload(p.uploaded, p.at, Date.now());
      let skip = false;
      if (p.uploaded && !reuse) {
        const st = await attachmentsApi.pathState(p.uploaded);
        if (st === null) {
          failed.push(p);
          msgs.push(`${p.file.name}: upload failed.`);
          skip = true;
        } else if (st !== "none") {
          if (st === "removed") msgs.push(`${p.file.name} was saved, then removed.`);
          skip = true;
        }
      }
      if (!skip) {
        const res = await attachmentsApi.attachFile(owner, p.file, reuse);
        if (res.status === "refused") msgs.push(res.reason);
        else if (res.status === "failed") {
          failed.push({ file: p.file, uploaded: res.path, at: reuse && res.path === reuse ? p.at : Date.now() });
          msgs.push(`${p.file.name}: upload failed.`);
        }
      }
      setUploading({ done: i + 1, total: items.length });
    }
    setUploading(null);
    setPending(failed);
    setErrors(msgs);
    await reload();
  };

  const addFiles = (files: FileList | File[] | null | undefined) => {
    const list = [...(files ?? [])];
    if (list.length && !uploading) upload(list.map((file) => ({ file, uploaded: null, at: 0 })));
  };

  const addInfo = async () => {
    setSaving(true);
    setErrors([]);
    const res = await attachmentsApi.addInfo(owner, info);
    setSaving(false);
    if (res.status === "saved") {
      setInfo("");
      setComposing(false);
      await reload();
    } else {
      setErrors([res.status === "invalid" ? res.detail : res.status === "not_found" ? "This job was removed." : "Failed"]);
    }
  };

  const open = async (a: JobAttachment) => {
    setErrors([]);
    if (!(await openFile(a))) setErrors(["Couldn't open that file."]);
  };

  const remove = async (a: JobAttachment) => {
    setErrors([]);
    const res = await attachmentsApi.remove(a);
    if (res.status !== "saved") setErrors(["Failed"]);
    await reload();
  };

  const drop = readOnly
    ? {}
    : {
        onDragOver: (e: React.DragEvent) => {
          if (![...e.dataTransfer.types].includes("Files")) return;
          e.preventDefault();
          setDragging(true);
        },
        onDragLeave: () => setDragging(false),
        onDrop: (e: React.DragEvent) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          setDragging(false);
          addFiles(e.dataTransfer.files);
        },
      };

  const busy = !!uploading;
  const controls = !readOnly && (
    <>
      <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => (setComposing((c) => !c), setErrors([]))}>
        <IconPlus size={14} /> Note or link
      </button>
      <button type="button" className="btn btn-sm" disabled={busy} onClick={() => input.current?.click()}>
        {uploading ? (uploading.total > 1 ? `Uploading ${uploading.done + 1} of ${uploading.total}…` : "Uploading…") : (
          <>
            <IconPaperclip size={14} /> Add file
          </>
        )}
      </button>
      <input
        ref={input}
        type="file"
        accept={ATTACHMENT_ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = ""; // choosing the same file again still fires
          addFiles(files);
        }}
      />
    </>
  );

  const compose = composing && !readOnly && (
    <form className={s.attachEdit} onSubmit={(e) => (e.preventDefault(), addInfo())}>
      <textarea
        className="input"
        rows={3}
        aria-label="Note or link"
        placeholder="Paste a link, or type a note"
        value={info}
        maxLength={20000}
        autoFocus
        onChange={(e) => setInfo(e.target.value)}
      />
      <div className={s.actions}>
        <button type="submit" className="btn btn-sm" disabled={saving || !info.trim()}>
          {saving ? "Saving…" : "Add"}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={saving} onClick={() => (setComposing(false), setInfo(""))}>
          Cancel
        </button>
      </div>
    </form>
  );

  const items = data && data.length > 0 && (
    <div>
      {data.map((a) =>
        editing === a.id ? (
          <div key={a.id} className={s.fileRow}>
            <EditItem item={a} onDone={() => (setEditing(null), reload())} />
          </div>
        ) : (
          <div key={a.id} className={s.attachItem}>
            <div className={s.fileRow}>
              {a.kind === "link" && a.url ? (
                <a className={s.fileOpen} href={a.url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>
                  <span className={s.fileName}>{a.label}</span>
                  <span className={s.meta}>{meta(a)}</span>
                </a>
              ) : (
                <button
                  type="button"
                  className={s.fileOpen}
                  aria-expanded={a.kind === "note" ? expanded === a.id : undefined}
                  onClick={() => (a.kind === "note" ? setExpanded(expanded === a.id ? null : a.id) : open(a))}
                >
                  <span className={s.fileName}>{a.label}</span>
                  <span className={s.meta}>{meta(a)}</span>
                </button>
              )}
              {!readOnly && (
                <>
                  <button type="button" className="btn btn-ghost btn-sm" aria-label={`Edit ${a.label}`} onClick={() => setEditing(a.id)}>
                    Edit
                  </button>
                  <button type="button" className="icon-btn" aria-label={`Remove ${a.label}`} onClick={() => remove(a)}>
                    <IconX size={16} />
                  </button>
                </>
              )}
            </div>
            {a.kind === "note" && (
              <p className={`${s.clamp} ${s.attachNote} ${expanded === a.id ? "" : s.clamped}`}>{a.body}</p>
            )}
          </div>
        ),
      )}
    </div>
  );

  const loadFailed = state === "failed" && !data && (
    <p className={s.error} role="alert">
      Failed to load.{" "}
      <button type="button" className="btn btn-sm" onClick={reload}>
        Retry
      </button>
    </p>
  );

  const problems = (
    <>
      {errors.length > 0 && (
        <div className={s.actions} role="alert">
          {errors.map((m, i) => (
            <p key={i} className={s.error}>
              {m}
            </p>
          ))}
        </div>
      )}
      {pending.length > 0 && !busy && (
        <div className={s.actions}>
          <button type="button" className="btn btn-sm" onClick={() => upload(pending)}>
            Retry {pending.length === 1 ? pending[0].file.name : `${pending.length} files`}
          </button>
        </div>
      )}
    </>
  );

  if (folded) {
    const summary = data ? attachmentsSummary(data) : state === "failed" ? "Couldn’t load" : "Loading…";
    return (
      <Disclosure icon={<IconPaperclip size={18} />} title="Attachments" label="Attachments" summary={summary}
        className={dragging ? s.dropping : undefined} {...drop}>
        {loadFailed || items}
        {readOnly && data?.length === 0 && <p className={s.note}>Add them on the application.</p>}
        {problems}
        {compose}
        {controls && (
          <div className={s.actions}>
            {controls}
            {data?.length === 0 && !compose && <span className={s.meta}>Files up to 10 MB each</span>}
          </div>
        )}
      </Disclosure>
    );
  }

  return (
    <section className={`card pad ${s.section} ${dragging ? s.dropping : ""}`} aria-label="Attachments" {...drop}>
      <div className={s.head}>
        <span className="label">Attachments</span>
        {controls && <span className={s.actions}>{controls}</span>}
      </div>
      {compose}
      {loadFailed || (!data ? (
        <p className={s.note}>Loading…</p>
      ) : data.length === 0 ? (
        <p className={s.note}>{readOnly ? "No attachments." : "Nothing attached yet. Add an interview packet, a photo, a note or a link."}</p>
      ) : items)}
      {problems}
    </section>
  );
}

/** The paperclip and count on a list row; nothing when there are none. */
export function AttachmentCount({ n }: { n: number | undefined }) {
  if (!n) return null;
  return (
    <span className={s.clip} aria-label={`${n} ${n === 1 ? "attachment" : "attachments"}`}>
      <IconPaperclip size={12} />
      {n}
    </span>
  );
}

/**
 * "Purge removed attachments (N)": permanently deletes the files of removed attachments,
 * and stray uploads no attachment points at (over a day old). Asks first, naming what will
 * go; a purged attachment can never be restored by Undo. Same flow as PurgeRemovedResumes.
 */
export function PurgeRemovedAttachments() {
  const [status, setStatus] = useState<PurgeStatus | null | "failed">(null);
  const [confirming, setConfirming] = useState<PurgeStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  const load = useCallback(async () => {
    const st = await attachmentsApi.purgeStatus();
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
    else if (st) setMsg({ text: "Nothing to purge." });
  };

  const purge = async (confirmed: PurgeStatus) => {
    setBusy(true);
    setMsg(null);
    const res = await attachmentsApi.purge(confirmed);
    setBusy(false);
    setConfirming(null);
    setMsg(purgeMessage(res));
    await load();
  };

  const n = status && status !== "failed" ? status.files : null;
  return (
    <>
      <div className="card list">
        <button type="button" className="row" disabled={busy || status === null} onClick={() => (status === "failed" ? load() : ask())}>
          <span className="row-label" style={n ? { color: "var(--danger)" } : undefined}>
            Purge removed attachments{n != null ? ` (${n})` : ""}
          </span>
          <span className="row-value">{status === "failed" ? "Retry" : status === null ? "…" : n === 0 ? "None" : ""}</span>
        </button>
      </div>
      {confirming && (
        <div className={`card pad ${s.section}`} role="alertdialog" aria-label="Confirm purge">
          <p style={{ margin: 0 }}>
            Permanently delete the files of {attachmentPurgeWhat(confirming)}? This can&apos;t be undone, and Undo won&apos;t bring them back.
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
