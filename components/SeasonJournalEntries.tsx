"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { logicalToday } from "@/lib/date";
import type { CustomJournal } from "@/lib/journals";
import type { JournalEntry } from "@/lib/JournalEntry";
import { loadSeasonJournalEntries } from "@/lib/loadSeasonJournalEntries";
import type { NoteKind } from "@/lib/notesData";
import type { SeasonJournalPick } from "@/lib/SeasonJournalPick";
import { seasonJournalChoices } from "@/lib/seasonJournalChoices";
import { seasonJournalSources } from "@/lib/seasonJournalSources";
import { seasonJournalWindow } from "@/lib/seasonJournalWindow";
import type { Season } from "@/lib/seasonsData";
import { setSeasonJournal } from "@/lib/setSeasonJournal";
import { useDataChanged } from "@/lib/undo";
import { IconChevron } from "./Icons";
import { JournalEntryOverlay } from "./JournalEntryOverlay";
import styles from "./SeasonJournalEntries.module.css";

const fmtDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

const MISSING = {
  start: "This season has no start date. Add one",
  end: "This season has no end date. Add one",
  both: "This season has no dates. Add them",
};

/**
 * "Journal entries from this season": the entries the user wrote, between the season's dates, in
 * the journals they picked for it. Read straight from the journals and opened in the journal's
 * own reader, so nothing is copied or changed. Nothing loads until the section is opened, and
 * nothing shows until at least one journal is picked.
 */
export function SeasonJournalEntries({ season, current, picks, owner, journals, onEditDates }: {
  season: Season;
  current: boolean;
  picks: SeasonJournalPick[] | null;
  owner: boolean;
  journals: CustomJournal[] | null;
  onEditDates: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<{ key: string; rows: JournalEntry[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [pickError, setPickError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [entry, setEntry] = useState<JournalEntry | null>(null);
  const request = useRef<AbortController | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  const span = seasonJournalWindow(season, current, logicalToday());
  const choices = useMemo(() => seasonJournalChoices(owner, journals ?? []), [owner, journals]);
  const sources = useMemo(() => seasonJournalSources(season.id, picks ?? [], owner, journals ?? []), [season.id, picks, owner, journals]);
  const range = "from" in span ? span : null;
  const key = range ? `${range.from}|${range.through}|${sources.map((s) => `${s.kind}:${s.journalId}`).join(",")}` : "";
  const nameOf = (e: JournalEntry) => sources.find((s) => s.kind === e.kind && s.journalId === (e.journal_id ?? null))?.name ?? "";

  const reload = useCallback(() => {
    request.current?.abort();
    if (!open || !range || !sources.length) return;
    const controller = new AbortController();
    request.current = controller;
    setFailed(false);
    loadSeasonJournalEntries(range, sources, controller.signal).then((rows) => {
      if (!controller.signal.aborted) setResult({ key, rows });
    }, () => {
      if (!controller.signal.aborted) setFailed(true);
    });
    // key stands in for range and sources, which are rebuilt on every render.
  }, [open, key]);

  useDataChanged(reload);
  useEffect(() => {
    reload();
    return () => request.current?.abort();
  }, [reload]);

  const toggle = async (choice: (typeof choices)[number], on: boolean) => {
    setBusy(true);
    setPickError(!(await setSeasonJournal({ seasonId: season.id, kind: choice.kind, journalId: choice.journalId }, on)));
    setBusy(false);
  };

  const rows = result?.key === key ? result.rows : null;

  return (
    <details className={styles.section} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span className="label">Journal entries from this season</span>
        <IconChevron />
      </summary>
      {open && (
        <div className={styles.body}>
          {!range ? (
            <div className={styles.notice}>
              <p>{MISSING["missing" in span ? span.missing : "both"]} to see the journal entries written during it{current ? " (the current season only needs a start date)" : ""}.</p>
              <button type="button" className="btn btn-sm" onClick={onEditDates}>Set dates</button>
            </div>
          ) : (
            <p className="faint">
              Entries dated {fmtDate(range.from)} through {fmtDate(range.through)}
              {current && !season.endsOn ? " (today, until the season has an end date)" : ""}, in the journals you pick.
            </p>
          )}

          <fieldset className={styles.picker} disabled={busy || !picks || !journals}>
            <legend>Journals to include</legend>
            {choices.map((c) => {
              const on = sources.some((s) => s.kind === c.kind && s.journalId === c.journalId);
              return (
                <label key={`${c.kind}:${c.journalId}`}>
                  <input type="checkbox" checked={on} onChange={(e) => void toggle(c, e.target.checked)} />
                  {c.name}
                </label>
              );
            })}
          </fieldset>
          {pickError && <p role="alert">Couldn’t save that choice. Try again.</p>}

          {range && (!sources.length ? (
            picks && <p className={styles.empty} role="status">No journals picked yet. Pick one above to read its entries from this season.</p>
          ) : failed ? (
            <p role="alert">Couldn’t load the entries. <button type="button" className="btn btn-sm" onClick={reload}>Retry</button></p>
          ) : !rows ? (
            <p role="status" className="muted">Loading entries…</p>
          ) : !rows.length ? (
            <p className={styles.empty} role="status">No entries in {sources.map((s) => s.name).join(", ")} between these dates.</p>
          ) : (
            <ol className={styles.list}>
              {rows.map((row) => (
                <li key={row.id}>
                  <button type="button" className={styles.entry} onClick={(e) => {
                    previousFocus.current = e.currentTarget;
                    setEntry(row);
                  }}>
                    <time dateTime={row.created_at}>
                      {fmtDate(row.logical_date)}, {new Date(row.created_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} · {nameOf(row)}
                    </time>
                    {row.title && <strong>{row.title}</strong>}
                    <span className={styles.preview}>{row.body}</span>
                  </button>
                </li>
              ))}
            </ol>
          ))}
        </div>
      )}
      {entry && (
        <JournalEntryOverlay key={entry.id} entry={entry} kind={entry.kind as NoteKind} journalId={entry.journal_id ?? undefined} onClose={() => {
          setEntry(null);
          requestAnimationFrame(() => previousFocus.current?.focus({ preventScroll: true }));
          reload();
        }} />
      )}
    </details>
  );
}
