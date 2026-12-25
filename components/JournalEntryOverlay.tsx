"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { fmtDay, fmtDow, logicalToday } from "@/lib/date";
import { journalCategories } from "@/lib/journalCategories";
import type { CustomJournal } from "@/lib/journals";
import type { JournalEntry } from "@/lib/JournalEntry";
import { notesApi, type NoteKind } from "@/lib/notesData";
import { useAiOff } from "@/lib/ai/useAiOff";
import { useDictation } from "@/lib/useDictation";
import { useJournalDraft } from "@/lib/useJournalDraft";
import { CategoryChips } from "./CategoryChips";
import { JournalFormattedBody } from "./JournalFormattedBody";
import { JournalPhotos } from "./JournalPhotos";
import styles from "./JournalEntryOverlay.module.css";

export function JournalEntryOverlay({ entry, kind, journalId, owner, journals, onClose }: {
  entry: JournalEntry | null;
  kind: NoteKind;
  journalId?: string;
  owner: boolean;
  journals: CustomJournal[] | null;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(!entry);
  const [title, setTitle] = useState(entry?.title ?? "");
  const [body, setBody] = useState(entry?.body ?? "");
  const [formatted, setFormatted] = useState(entry?.body_format === "markdown");
  const [date, setDate] = useState(() => entry?.logical_date ?? logicalToday());
  const [destination, setDestination] = useState(() => entry ? entry.journal_id ?? entry.kind : journalId ?? kind);
  const [feedback, setFeedback] = useState("");
  const [closing, setClosing] = useState(false);
  const draft = useJournalDraft(entry?.id ?? JSON.stringify([kind, journalId]), (recovered) => {
    setTitle(recovered.title);
    setBody(recovered.body);
    setDate(recovered.date);
    setFormatted(recovered.formatted);
    setDestination(recovered.destination);
    setEditing(true);
  });
  const [created, setCreated] = useState<CustomJournal[]>([]);
  const known = useMemo(() => [...(journals ?? []), ...created.filter((c) => !journals?.some((j) => j.id === c.id))], [journals, created]);
  const categories = useMemo(() => journalCategories(owner, known), [owner, known]);
  const pick = (next: string) => {
    setDestination(next);
    draft.write({ title, body, date, destination: next, formatted });
  };
  const [transcript, setTranscript] = useState("");
  const aiOff = useAiOff();
  const dictation = useDictation(setTranscript, (message) => setFeedback(`${message}. You can type your entry below.`));
  const cancelDictation = dictation.cancel;
  useEffect(() => {
    if (aiOff !== false) cancelDictation();
  }, [aiOff, cancelDictation]);

  const heading = useRef<HTMLHeadingElement>(null);
  const bodyInput = useRef<HTMLTextAreaElement>(null);
  const closeRequested = useRef(false);
  const saved = useRef({ id: entry?.id ?? null, title: entry?.title ?? "", body: entry?.body ?? "", date, destination, formatted });

  useEffect(() => {
    if (editing) bodyInput.current?.focus();
    else heading.current?.focus();
  }, [editing]);

  async function save() {
    const previous = saved.current;
    const next = { title: title.trim(), body, date, destination, formatted };
    if (next.title === previous.title && next.body === previous.body && next.date === previous.date &&
      next.destination === previous.destination && next.formatted === previous.formatted) return true;
    const empty = !next.title && !next.body.trim();
    if (empty && !previous.id) return true;
    const selectedKind = ["personal", "journal", "content", "uncategorized"].includes(destination) ? destination as NoteKind : "custom";
    const selectedId = selectedKind === "custom" ? destination : null;
    const format = formatted ? "markdown" : null;
    const result = !previous.id
      ? await notesApi.captureJournalEntry(draft.id ?? crypto.randomUUID(), selectedKind, date, next.body, next.title, selectedId, format)
      : empty ? await notesApi.remove(previous.id)
        : await notesApi.updateJournalEntry(previous.id, next.body, next.title, date, selectedKind, selectedId, format);
    return result.status === "saved";
  }

  async function done() {
    if (!editing) {
      onClose();
      return;
    }
    if (closeRequested.current) return;
    dictation.cancel();
    closeRequested.current = true;
    setClosing(true);
    setFeedback("Saving entry…");
    if (await save().catch(() => false)) {
      draft.clear();
      onClose();
    } else {
      closeRequested.current = false;
      setClosing(false);
      setFeedback("Couldn’t save the entry. Try Done again.");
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
        const controls = [...event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled)")];
        if (event.shiftKey && (document.activeElement === controls[0] || document.activeElement === heading.current)) {
          event.preventDefault();
          controls.at(-1)?.focus();
        } else if (!event.shiftKey && document.activeElement === controls.at(-1)) {
          event.preventDefault();
          controls[0]?.focus();
        }
      }}>
      <div className={`editor-bar ${styles.bar}`}>
        <h1 ref={heading} tabIndex={-1}>{date ? `${fmtDow(date)} ${fmtDay(date)}` : "Journal entry"}</h1>
        <button type="button" className="btn btn-ghost btn-sm" disabled={!body} onClick={copy}>Copy</button>
        {editing ? (
          <button type="button" className="btn btn-primary btn-sm" onClick={done} disabled={closing || dictation.listening || Boolean(transcript) || !date}>Done</button>
        ) : (
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>Edit</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={done}>Back</button>
          </>
        )}
      </div>
      {(feedback || draft.status) && <p className={styles.feedback} role="status">{feedback || draft.status}</p>}
      {editing ? (
        <>
          <div className={styles.options}>
            <CategoryChips label="Category" categories={categories} selected={destination} journals={known} disabled={closing}
              onPick={(category) => pick(category.key)} onCreated={(saved) => {
                setCreated((list) => [...list, saved]);
                pick(saved.id);
              }} />
            <label>Entry date <input type="date" value={date} max={logicalToday()} required disabled={closing} onChange={(event) => {
              const picked = event.target.value;
              if (!picked || picked > logicalToday()) return;
              setDate(picked);
              draft.write({ title, body, destination, date: picked, formatted });
            }} /></label>
            <label><input type="checkbox" checked={formatted} disabled={closing} onChange={(event) => {
              setFormatted(event.target.checked);
              draft.write({ title, body, date, destination, formatted: event.target.checked });
            }} /> Enable formatting</label>
            {formatted && <p>Use # for headings, - or 1. for lists, **bold** and *italics*.</p>}
          </div>
          <input className={styles.title} type="text" aria-label="Title (optional)" placeholder="Title (optional)"
            value={title} onChange={(event) => {
              setTitle(event.target.value);
              draft.write({ title: event.target.value, body, date, destination, formatted });
              setFeedback("");
            }} disabled={closing} />
          {aiOff === false && dictation.supported && (
            <button type="button" className="btn btn-ghost btn-sm" disabled={closing || Boolean(transcript) && !dictation.listening}
              onClick={() => dictation.listening ? dictation.stop() : dictation.start("")}>
              {dictation.listening ? "Stop dictation" : "Dictate"}
            </button>
          )}
          {transcript && (
            <section aria-label="Dictation review">
              <p>{transcript}</p>
              <button type="button" className="btn btn-sm" disabled={dictation.listening} onClick={() => {
                dictation.cancel();
                const next = body ? `${body} ${transcript}` : transcript;
                setBody(next);
                draft.write({ title, body: next, date, destination, formatted });
                setTranscript("");
                bodyInput.current?.focus();
              }}>Add dictation to entry</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => {
                dictation.cancel();
                setTranscript("");
              }}>Discard dictation</button>
            </section>
          )}
          <textarea ref={bodyInput} className={styles.body} aria-label="Entry text" value={body} placeholder="Write here…"
            onChange={(event) => {
              setBody(event.target.value);
              draft.write({ title, body: event.target.value, date, destination, formatted });
              setFeedback("");
            }} spellCheck autoCapitalize="sentences" disabled={closing} />
        </>
      ) : (
        <article className={styles.reader}>
          {title && <h2>{title}</h2>}
          {formatted ? <JournalFormattedBody body={body} /> : <div>{body}</div>}
        </article>
      )}
      {entry ? <div className={styles.photos}><JournalPhotos entryId={entry.id} editing={editing && !closing} /></div>
        : editing && <p className={styles.options}>Save the entry to add photos.</p>}
    </div>
  );
}
