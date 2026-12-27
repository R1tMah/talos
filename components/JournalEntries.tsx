"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { fmtDay, fmtDow } from "@/lib/date";
import type { CustomJournal } from "@/lib/journals";
import type { JournalEntry } from "@/lib/JournalEntry";
import type { ExportDef } from "@/lib/exports/ExportDef";
import { filterJournalEntries } from "@/lib/filterJournalEntries";
import { journalCategories } from "@/lib/journalCategories";
import { journalCategoryHref } from "@/lib/journalCategoryHref";
import { journalEntryCategoryKey } from "@/lib/journalEntryCategoryKey";
import { loadJournalEntries } from "@/lib/loadJournalEntries";
import { notesApi } from "@/lib/notesData";
import { useIsTextLocked } from "@/lib/privateJournals/useIsTextLocked";
import { useUnlockFirst } from "@/lib/privateJournals/useUnlockFirst";
import { useDataChanged } from "@/lib/undo";
import { CategoryChips } from "./CategoryChips";
import { SwipeRow } from "./DataTable";
import { ExportButton } from "./ExportButton";
import { GroupIcon } from "./GroupIcon";
import { IconChevron } from "./Icons";
import { JournalEntryOverlay } from "./JournalEntryOverlay";
import { LockedNotice } from "./LockedNotice";
import { ArchiveButton, ArchivedBar } from "./TabArchive";
import { ScreenHeader } from "./ui";
import styles from "./JournalEntries.module.css";

export function JournalEntries({ kind, journalId, title, owner, journals, journalsFailed, exportDef, actions, allEntries = false }: {
  kind: "personal" | "journal" | "content" | "custom" | "uncategorized";
  allEntries?: boolean;
  journalId?: string;
  title: string;
  owner: boolean;
  journals: CustomJournal[] | null;
  journalsFailed?: boolean;
  exportDef?: ExportDef;
  actions: ReactNode;
}) {
  const [result, setResult] = useState<{ all: boolean; owner: boolean; rows: JournalEntry[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [through, setThrough] = useState("");
  const all = allEntries;
  const router = useRouter();
  const [entry, setEntry] = useState<JournalEntry | null | undefined>(undefined);
  const [writeError, setWriteError] = useState(false);
  const request = useRef<AbortController | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const isLocked = useIsTextLocked();
  const unlockFirst = useUnlockFirst();

  const reload = useCallback(() => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setFailed(false);
    void loadJournalEntries(kind, journalId, owner, all, controller.signal).then((rows) => {
      if (!controller.signal.aborted) setResult({ all, owner, rows });
    }, () => {
      if (!controller.signal.aborted) setFailed(true);
    });
  }, [kind, journalId, owner, all]);

  useDataChanged(reload);
  useEffect(() => {
    reload();
    return () => request.current?.abort();
  }, [reload]);

  const rows = result?.all === all && (!all || result.owner === owner) ? result.rows : null;
  const nameById = useMemo(() => new Map(journals?.map((journal) => [journal.id, journal.name])), [journals]);
  const categories = useMemo(() => journalCategories(owner, journals), [owner, journals]);
  const chips = useMemo(() => [{ key: "all", label: "All", href: journalCategoryHref("all") }, ...categories], [categories]);
  const categoryByKey = useMemo(() => new Map(categories.map((category) => [category.key, category])), [categories]);
  const shown = useMemo(() => filterJournalEntries(
    rows?.filter((row) => !all || !row.journal_id || nameById.has(row.journal_id)) ?? [],
    query, from, through,
  ), [rows, query, from, through, all, nameById]);
  const filterCount = Number(Boolean(from || through));
  const filtered = Boolean(query.trim() || filterCount);

  const open = (selected: JournalEntry | null) => {
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setEntry(selected);
  };
  const close = () => {
    setEntry(undefined);
    requestAnimationFrame(() => previousFocus.current?.focus({ preventScroll: true }));
    reload();
  };
  const create = () => void unlockFirst(() => open(null));
  const clear = () => {
    setQuery("");
    setFrom("");
    setThrough("");
  };

  return (
    <>
      <main className="screen" inert={entry !== undefined}>
        <ScreenHeader title={title} back="/tabs" right={kind === "personal" ? (
          <><ArchiveButton tab="personal" /><ExportButton tab="personal" /></>
        ) : all ? <ExportButton tab="journals" /> : exportDef && <ExportButton def={exportDef} />} />
        {kind === "personal" && <ArchivedBar tab="personal" />}
        <CategoryChips label="Categories" categories={chips} selected={all ? "all" : journalId ?? kind} journals={journals}
          onPick={(category) => router.push(category.href)} onCreated={(saved) => router.push(journalCategoryHref(saved.id))} />
        <div className={styles.actions}>
          <button type="button" className="btn btn-primary" onClick={create}>New entry</button>
          {actions}
        </div>
        <section className={styles.filters} aria-label="Filter entries">
          <input type="search" aria-label="Search entries" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search entries" />
          <details className={styles.advanced}>
            <summary>
              Filters{filterCount > 0 && ` (${filterCount})`}
              <IconChevron size={14} />
            </summary>
            <div className={styles.options}>
              <div className={styles.dates}>
                <label>From<input type="date" value={from} max={through || undefined} onChange={(event) => setFrom(event.target.value)} /></label>
                <label>Through<input type="date" value={through} min={from || undefined} onChange={(event) => setThrough(event.target.value)} /></label>
              </div>
              {filtered && <button type="button" className="btn btn-sm btn-ghost" onClick={clear}>Clear filters</button>}
            </div>
          </details>
        </section>
        {all && !journals && <p role={journalsFailed ? "alert" : "status"} className="muted">
          {journalsFailed ? "Couldn’t load custom journals." : "Loading custom journals…"}
        </p>}
        {failed && <p role="alert">Couldn’t load entries. <button type="button" className="btn btn-sm" onClick={reload}>Retry</button></p>}
        {!failed && !rows && <p role="status" className="muted">Loading entries…</p>}
        {rows && !failed && (shown.length ? shown.map((row, index) => {
          const month = row.logical_date.slice(0, 7);
          const divider = month !== shown[index - 1]?.logical_date.slice(0, 7);
          const category = categoryByKey.get(journalEntryCategoryKey(row));
          const locked = isLocked(row) || isLocked(row.body) || isLocked(row.title);
          return (
            <div key={row.id} className={styles.entry}>
              {divider && <h2 className={styles.month}>{new Date(month + "-01T12:00:00").toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h2>}
              <SwipeRow cols="minmax(0, 1fr)" onClick={() => void unlockFirst(() => !locked && open(row))} onDelete={async () => {
                setWriteError((await notesApi.remove(row.id)).status !== "saved");
                reload();
              }}>
                <div className={styles.summary}>
                  <div className={styles.meta}>
                    <time dateTime={row.created_at}>
                      {fmtDow(row.logical_date)} {fmtDay(row.logical_date)}, {new Date(row.created_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                    </time>
                    {all && category && <span className={styles.category}><GroupIcon name={category.icon ?? "book"} size={12} />{category.label}</span>}
                  </div>
                  {!locked && row.title && <strong>{row.title}</strong>}
                  <div className={styles.preview}>{locked ? <LockedNotice /> : row.body}</div>
                </div>
              </SwipeRow>
            </div>
          );
        }) : (
          <div className="card">
            <p role="status">{filtered ? "No entries match those filters." : "This journal has no entries yet."}</p>
            <button type="button" className="btn btn-sm" onClick={filtered ? clear : create}>{filtered ? "Clear filters" : "Write an entry"}</button>
          </div>
        ))}
        {writeError && <p role="alert">Couldn’t delete the entry.</p>}
      </main>
      {entry !== undefined && <JournalEntryOverlay entry={entry} kind={kind} journalId={journalId} owner={owner} journals={journals} onClose={close} />}
    </>
  );
}
