"use client";

import { ArchiveButton, ArchivedBar } from "./TabArchive";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { fmtDay, fmtDow, logicalToday } from "@/lib/date";
import { notesApi, useNotes, type NoteKind } from "@/lib/notesData";
import type { ExportDef } from "@/lib/exports/ExportDef";
import { SwipeRow } from "./DataTable";
import { FullScreenEditor } from "./Editor";
import { IconCheck } from "./Icons";
import { ExportButton } from "./ExportButton";
import { PageSkeleton } from "./Skeleton";
import { EmptyState, Fab, ScreenHeader } from "./ui";
import { LoadFailed } from "./LoadFailed";

/** The entry being edited. `id` is null for a new entry that hasn't been saved yet. */
interface Draft {
  id: string | null;
  date: string;
  text: string;
  saved: string;
}

/**
 * Dated plain-text entries from Supabase (content ideas, work journal). Tap to edit,
 * swipe to delete. Text is saved exactly as typed, on Done or when the app goes to
 * the background, not on every keystroke. With `checkable`, each entry has a box to
 * mark it done; done entries stay on the list, struck through, below the open ones.
 * `switcher` sits under the header (Journals uses it to switch between notepads); `back` is
 * where the header's back arrow goes.
 */
export function NotepadScreen({
  kind, journalId, exportDef, headerActions, title, checkable, switcher, back = "/tabs",
}: {
  kind: NoteKind;
  journalId?: string | null;
  exportDef?: ExportDef;
  headerActions?: ReactNode;
  title: string;
  checkable?: boolean;
  switcher?: ReactNode;
  back?: string;
}) {
  const { rows, failed, reload } = useNotes(kind, journalId);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState<"" | "Copied" | "Failed">("");

  /** Just this entry's text, exactly as written (the header's Export copies the whole tab). */
  const copyEntry = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("Copied");
    } catch {
      setCopied("Failed");
    }
    setTimeout(() => setCopied(""), 2000);
  };

  const save = useCallback(async (d: Draft): Promise<Draft | null> => {
    if (d.text === d.saved) return d;
    // A new entry with nothing in it is simply not created.
    if (d.id === null && !d.text.trim()) return d;
    const res = d.id === null ? await notesApi.add(kind, d.date, d.text, journalId) : await notesApi.setBody(d.id, d.text, kind);
    if (res.status !== "saved") return null;
    return { ...d, id: d.id ?? res.id ?? null, saved: d.text };
  }, [kind, journalId]);

  // iOS fires visibilitychange when switching apps or locking the phone.
  useEffect(() => {
    if (!draft) return;
    const onHide = async () => {
      if (document.visibilityState !== "hidden") return;
      const next = await save(draft);
      if (next) setDraft(next);
      setError(!next);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [draft, save]);

  const done = async () => {
    if (!draft) return;
    // Clearing an existing entry removes it (soft delete), as before.
    const res = draft.id !== null && !draft.text.trim() ? await notesApi.remove(draft.id) : null;
    const ok = res ? res.status === "saved" : (await save(draft)) !== null;
    setError(!ok);
    if (!ok) return; // stay in the editor so nothing typed is lost
    setDraft(null);
    reload();
  };

  if (!rows) {
    return failed ? (
      <main className="screen">
        <ScreenHeader title={title} back={back} />
        {switcher}
        <LoadFailed message={`Couldn’t load ${title}.`} onRetry={reload} />
      </main>
    ) : (
      <PageSkeleton />
    );
  }

  const create = () => setDraft({ id: null, date: logicalToday(), text: "", saved: "" });
  // Open entries first, then done; newest first within each (the stable sort keeps the query's order).
  const shown = checkable ? [...rows].sort((a, b) => Number(a.done) - Number(b.done)) : rows;

  const builtInTab =
    kind === "personal" || kind === "talos" || kind === "sysdesign" || kind === "aiassisted" ? kind : null;

  return (
    <main className="screen">
      <ScreenHeader
        title={title}
        back={back}
        right={
          builtInTab ? (
            <>
              <ArchiveButton tab={builtInTab} />
              <ExportButton tab={builtInTab} />
            </>
          ) : (
            <>
              {headerActions}
              {exportDef && <ExportButton def={exportDef} />}
            </>
          )
        }
      />
      {switcher}
      {builtInTab && <ArchivedBar tab={builtInTab} />}
      {rows.length === 0 ? (
        <div className="card">
          <EmptyState text="No entries." onAdd={create} />
        </div>
      ) : (
        <div className="card table">
          {shown.map((n) => (
            <SwipeRow
              key={n.id}
              cols="1fr"
              onClick={() => setDraft({ id: n.id, date: n.date, text: n.body, saved: n.body })}
              onDelete={async () => {
                setError((await notesApi.remove(n.id)).status !== "saved");
                reload();
              }}
            >
              <div className={`note-row${checkable ? " checkable" : ""}${n.done ? " done" : ""}`} style={{ padding: "4px 0" }}>
                {checkable && (
                  <button
                    type="button"
                    className="note-check"
                    role="checkbox"
                    aria-checked={n.done}
                    aria-label={n.done ? "Mark not done" : "Mark done"}
                    // Keep the row from treating the tap as a swipe or an edit.
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={async (e) => {
                      e.stopPropagation();
                      setError((await notesApi.setDone(n.id, !n.done)).status !== "saved");
                      reload();
                    }}
                  >
                    {n.done && <IconCheck size={14} />}
                  </button>
                )}
                <div className="note-main">
                  <span className="label num">
                    {fmtDow(n.date)} {fmtDay(n.date)}, {n.time}
                  </span>
                  <div className="note-text">{n.body}</div>
                </div>
              </div>
            </SwipeRow>
          ))}
        </div>
      )}
      {error && !draft && (
        <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
          Couldn’t save. Check your connection and try again.
        </p>
      )}
      <Fab onClick={create} label="New entry" />
      {draft && (
        <FullScreenEditor
          title={`${fmtDow(draft.date)} ${fmtDay(draft.date)}`}
          value={draft.text}
          onChange={(text) => setDraft({ ...draft, text })}
          onDone={done}
          note={error ? <span role="alert" style={{ color: "var(--danger)" }}>Couldn’t save. Check your connection and try again.</span> : undefined}
          right={
            <>
              <button
                type="button" className="btn btn-ghost btn-sm" disabled={!draft.text.trim()} onClick={() => copyEntry(draft.text)}
                style={copied === "Failed" ? { color: "var(--danger)" } : undefined}
              >
                {copied || "Copy"}
              </button>
            </>
          }
        />
      )}
    </main>
  );
}
