"use client";

import Link from "next/link";
import { useState } from "react";
import type { DocumentVersion, LibraryDocument } from "@/lib/documents/LibraryDocument";
import type { UsedForJob } from "@/lib/documents/usedForJobs";
import { versionActions } from "@/lib/documents/versionActions";
import { versionMeta } from "@/lib/documents/versionMeta";
import { versionTitle } from "@/lib/documents/versionTitle";
import { softBreaks } from "@/lib/softBreaks";
import s from "./library.module.css";

export type VersionCommand = "open" | "download" | "make-working" | "use-for-jobs" | "duplicate" | "archive" | "unarchive" | "remove";

/**
 * One version on a document's page: its title (label, else file name), "Working copy" or
 * "Archived", type, size and date, the applications it was used for, and its actions. Open,
 * Download, Make working copy and Use for jobs are always in view; the rest are behind More. Edit label edits
 * in place. A link opens its address directly.
 */
export function VersionItem({ doc, version: v, used, onCommand, onLabel }: {
  doc: LibraryDocument;
  version: DocumentVersion;
  used: UsedForJob[];
  onCommand: (command: VersionCommand, v: DocumentVersion) => void;
  onLabel: (v: DocumentVersion, label: string) => Promise<string | null>;
}) {
  const [more, setMore] = useState(false);
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(v.label ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const actions = versionActions(doc, v);
  const working = doc.workingCopy?.id === v.id;
  const title = versionTitle(v);
  const has = (a: (typeof actions)[number]) => actions.includes(a);
  const menuId = `version-more-${v.id}`;

  const saveLabel = async () => {
    setBusy(true);
    setError(null);
    const failed = await onLabel(v, label);
    setBusy(false);
    if (failed) setError(failed);
    else setEditing(false);
  };

  return (
    <div className={s.item}>
      <div className={s.itemHead}>
        <span className={s.itemTitle}>
          <span className={s.itemName}>{softBreaks(title)}</span>
          <span className={s.meta}>{softBreaks(versionMeta(v))}</span>
        </span>
        {working && <span className="tag tag-accent">Working copy</span>}
        {v.archived && <span className="tag tag-outline">Archived</span>}
      </div>

      {used.length > 0 && (
        <div>
          <span className={s.meta}>Used for</span>
          <ul className={s.used}>
            {used.map((u) => (
              <li key={u.id}>
                {u.href ? <Link href={u.href} className={s.link}>{u.title}</Link> : u.title}
                {u.submitted ? " · submitted" : " · intended"}
              </li>
            ))}
          </ul>
        </div>
      )}

      {editing ? (
        <form className={s.actions} onSubmit={(e) => (e.preventDefault(), void saveLabel())}>
          <input className="input" aria-label="Version label" placeholder="Label (optional)" value={label} maxLength={200} autoFocus onChange={(e) => setLabel(e.target.value)} />
          <button type="submit" className="btn btn-sm" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => (setEditing(false), setLabel(v.label ?? ""), setError(null))}>Cancel</button>
        </form>
      ) : (
        <div className={s.actions}>
          {v.format === "link" && v.url ? (
            <a className="btn btn-ghost btn-sm" href={v.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${title}`}>Open</a>
          ) : (
            <button type="button" className="btn btn-ghost btn-sm" aria-label={`Open ${title}`} onClick={() => onCommand("open", v)}>Open</button>
          )}
          {has("download") && (
            <button type="button" className="btn btn-ghost btn-sm" aria-label={`Download ${title}`} onClick={() => onCommand("download", v)}>Download</button>
          )}
          {has("make-working") && (
            <button type="button" className="btn btn-sm" aria-label={`Make ${title} the working copy`} onClick={() => onCommand("make-working", v)}>Make working copy</button>
          )}
          {has("use-for-jobs") && (
            <button type="button" className="btn btn-ghost btn-sm" aria-label={`Use ${title} for jobs`} onClick={() => onCommand("use-for-jobs", v)}>Use for jobs</button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" aria-expanded={more} aria-controls={menuId} onClick={() => setMore(!more)}>
            {more ? "Less" : "More"}
          </button>
        </div>
      )}

      {more && !editing && (
        <div id={menuId} className={s.actions}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setMore(false), setEditing(true))}>Edit label</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setMore(false), onCommand("duplicate", v))}>Duplicate</button>
          {has("archive") && <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setMore(false), onCommand("archive", v))}>Archive</button>}
          {has("unarchive") && <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setMore(false), onCommand("unarchive", v))}>Unarchive</button>}
          <button type="button" className="btn btn-ghost btn-sm" style={{ color: "var(--danger)" }} onClick={() => (setMore(false), onCommand("remove", v))}>Remove</button>
        </div>
      )}
      {error && <p className={s.error} role="alert">{error}</p>}
    </div>
  );
}
