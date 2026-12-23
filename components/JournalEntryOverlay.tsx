"use client";

import { useEffect, useRef, useState } from "react";
import { fmtDay, fmtDow, logicalToday } from "@/lib/date";
import type { JournalEntry } from "@/lib/JournalEntry";
import { notesApi, type NoteKind } from "@/lib/notesData";
import styles from "./JournalEntryOverlay.module.css";

export function JournalEntryOverlay({ entry, kind, journalId, onClose }: {
  entry: JournalEntry | null;
  kind: NoteKind;
  journalId?: string;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(!entry);
  const [title, setTitle] = useState(entry?.title ?? "");
  const [body, setBody] = useState(entry?.body ?? "");
  const [date, setDate] = useState(() => entry?.logical_date ?? logicalToday());
  const [feedback, setFeedback] = useState("");
  const [closing, setClosing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const bodyInput = useRef<HTMLTextAreaElement>(null);
  const running = useRef(Promise.resolve(true));
  const closeRequested = useRef(false);
  const saved = useRef({ id: entry?.id ?? null, title: entry?.title ?? "", body: entry?.body ?? "", date });

  useEffect(() => {
    if (editing) bodyInput.current?.focus();
    else heading.current?.focus();
  }, [editing]);

  async function save(removeEmpty: boolean) {
    const next = { title: title.trim(), body, date };
    const job = running.current.then(async () => {
      const previous = saved.current;
      if (next.title === previous.title && next.body === previous.body && next.date === previous.date) return true;
      const empty = !next.title && !next.body.trim();
      if (empty && (!previous.id || !removeEmpty)) return true;
      const result = !previous.id
        ? await notesApi.addJournalEntry(kind, next.date, next.body, next.title, journalId)
        : empty ? await notesApi.remove(previous.id)
          : await notesApi.setJournalEntry(previous.id, next.body, next.title, next.date);
      if (result.status !== "saved") return false;
      saved.current = { id: previous.id ?? result.id ?? null, ...next };
      return true;
    }).catch(() => false);
    running.current = job;
    return job;
  }

  useEffect(() => {
    if (!editing) return;
    const hide = async () => {
      if (document.visibilityState === "hidden" && !closeRequested.current) {
        const ok = await save(false);
        if (!closeRequested.current) setFeedback(ok ? "" : "Couldn’t save the entry.");
      }
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  });

  async function done() {
    if (!editing) {
      onClose();
      return;
    }
    if (closeRequested.current) return;
    closeRequested.current = true;
    setClosing(true);
    if (await save(true)) {
      onClose();
    } else {
      closeRequested.current = false;
      setClosing(false);
      setFeedback("Couldn’t save the entry.");
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(body);
      setFeedback("Copied");
    } catch {
      setFeedback("Couldn’t copy the entry.");
    }
  }

  return (
    <div className={`editor ${styles.overlay}`} role="dialog" aria-modal aria-label={editing ? "Write journal entry" : "Read journal entry"}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !editing) onClose();
        if (event.key !== "Tab") return;
        const controls = [...event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), textarea:not(:disabled)")];
        if (event.shiftKey && (document.activeElement === controls[0] || document.activeElement === heading.current)) {
          event.preventDefault();
          controls.at(-1)?.focus();
        } else if (!event.shiftKey && document.activeElement === controls.at(-1)) {
          event.preventDefault();
          controls[0]?.focus();
        }
      }}>
      <div className={`editor-bar ${styles.bar}`}>
        {editing ? (
          <h1 ref={heading} tabIndex={-1}>
            <input className={styles.date} type="date" aria-label="Entry date" value={date} max={logicalToday()} required
              disabled={closing} onChange={(event) => {
                // Typing on a desktop can get past max, and clearing the field gives "".
                const picked = event.target.value;
                if (picked && picked <= logicalToday()) setDate(picked);
              }} />
          </h1>
        ) : (
          <h1 ref={heading} tabIndex={-1}>{fmtDow(date)} {fmtDay(date)}</h1>
        )}
        <button type="button" className="btn btn-ghost btn-sm" disabled={!body} onClick={copy}>Copy</button>
        {editing ? (
          <button type="button" className="btn btn-primary btn-sm" onClick={done} disabled={closing}>Done</button>
        ) : (
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>Edit</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={done}>Back</button>
          </>
        )}
      </div>
      {feedback && <p className={styles.feedback} role="status">{feedback}</p>}
      {editing ? (
        <>
          <input className={styles.title} type="text" aria-label="Title (optional)" placeholder="Title (optional)"
            value={title} onChange={(event) => setTitle(event.target.value)} disabled={closing} />
          <textarea ref={bodyInput} className={styles.body} aria-label="Entry text" value={body} placeholder="Write here…"
            onChange={(event) => setBody(event.target.value)} spellCheck autoCapitalize="sentences" disabled={closing} />
        </>
      ) : (
        <article className={styles.reader}>
          {title && <h2>{title}</h2>}
          <div>{body}</div>
        </article>
      )}
    </div>
  );
}
