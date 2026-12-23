"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { announceJournalImport } from "@/lib/announceJournalImport";
import { importJournalEntries } from "@/lib/importJournalEntries";
import type { JournalImportEntry } from "@/lib/JournalImportEntry";
import { journalImportKey } from "@/lib/journalImportKey";
import { useJournals } from "@/lib/journalsData";
import { parseJournalArchive } from "@/lib/parseJournalArchive";
import { seasonJournalChoices } from "@/lib/seasonJournalChoices";
import type { SeasonJournalSource } from "@/lib/SeasonJournalSource";
import { useIsOwner } from "@/lib/useIsOwner";
import { PageSkeleton } from "./Skeleton";
import { ScreenHeader } from "./ui";
import styles from "./JournalImportScreen.module.css";

const fmtDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const keyOf = (c: Pick<SeasonJournalSource, "kind" | "journalId">) => `${c.kind}:${c.journalId ?? ""}`;
const hrefOf = (c: SeasonJournalSource) =>
  c.kind === "custom" ? `/tabs/journals/${c.journalId}` : c.kind === "journal" ? "/tabs/journal" : c.kind === "uncategorized" ? "/tabs/journals?category=uncategorized" : `/tabs/${c.kind}`;

const MARKDOWN_EXAMPLE = `## 2025-03-04 21:15 — A title
The entry, exactly as written.

## 2025-03-05
An entry with no time or title.`;
const JSON_EXAMPLE = `[{ "date": "2025-03-04", "title": "A title", "body": "The entry.",
   "created_at": "2025-03-04T21:15:00-05:00" }]`;

/**
 * Brings a journal archive kept elsewhere into one journal the user picks: read the file, show
 * every entry's date, title and target journal, and import only on an explicit confirm. Entries
 * are stored exactly as written; ones already there are skipped; one Undo removes the import.
 */
export function JournalImportScreen() {
  const owner = useIsOwner();
  const { rows: journals, failed: journalsFailed } = useJournals();
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{ text: string; tone: "ok" | "error"; journal?: SeasonJournalSource } | null>(null);

  const choices = useMemo(() => seasonJournalChoices(owner === true, journals ?? []), [owner, journals]);
  const journal = choices.find((c) => keyOf(c) === target) ?? null;
  const parsed = useMemo(() => (text.trim() ? parseJournalArchive(text) : null), [text]);
  const repeats = useMemo(() => {
    const seen = new Set<string>();
    const out = new Set<JournalImportEntry>();
    for (const e of parsed?.entries ?? []) {
      const key = journalImportKey(e);
      if (seen.has(key)) out.add(e);
      else seen.add(key);
    }
    return out;
  }, [parsed]);

  if (owner === null || (!journals && !journalsFailed)) return <PageSkeleton />;

  const ready = Boolean(journal && parsed && !parsed.errors.length && parsed.entries.length);
  const toImport = (parsed?.entries.length ?? 0) - repeats.size;

  const choose = async (file: File | undefined) => {
    setOutcome(null);
    if (!file) return;
    setFileName(file.name);
    setText(await file.text());
  };

  const confirm = async () => {
    if (!journal || !parsed || !ready) return;
    setBusy(true);
    const res = await importJournalEntries(journal, parsed.entries);
    setBusy(false);
    if (res.status === "saved") {
      announceJournalImport(res, journal.name);
      setOutcome({
        tone: "ok",
        journal,
        text: `Imported ${res.inserted.toLocaleString("en-US")} ${res.inserted === 1 ? "entry" : "entries"} into ${journal.name}` +
          (res.skipped ? `; skipped ${res.skipped.toLocaleString("en-US")} already there or repeated.` : "."),
      });
      setText("");
      setFileName(null);
    } else {
      setOutcome({
        tone: "error",
        text: res.status === "invalid" ? res.detail : res.status === "not_found" ? "That journal isn’t available any more." : "Couldn’t import. Nothing was saved. Try again.",
      });
    }
  };

  return (
    <main className="screen">
      <ScreenHeader title="Import journal entries" back="/tabs/personal" />

      <details className={`card ${styles.formats}`}>
        <summary>Supported formats</summary>
        <p><strong>Markdown or plain text</strong> (.md, .txt). Each entry starts with a heading line: <code>#</code>, <code>##</code> or <code>###</code>, the date as YYYY-MM-DD, an optional 24-hour time (read as this device’s time zone), and an optional title after a dash or colon. Everything up to the next dated heading is the entry. Other headings stay part of the entry.</p>
        <pre>{MARKDOWN_EXAMPLE}</pre>
        <p><strong>JSON</strong> (.json). A list of entries, or <code>{"{ \"entries\": [...] }"}</code>. <code>date</code> and <code>body</code> are required, <code>title</code> is optional, and <code>created_at</code>, if given, must include its time zone.</p>
        <pre>{JSON_EXAMPLE}</pre>
        <p>Entries are saved exactly as written. Only the blank lines around an entry’s text are dropped. Without a time, an entry is timed at the import. An entry already in the journal with the same date, title and text is skipped, so importing the same file twice adds nothing.</p>
      </details>

      <div className={styles.form}>
        <label className={styles.field}>Journal to import into
          <select value={target} onChange={(e) => { setTarget(e.target.value); setOutcome(null); }}>
            <option value="" disabled>Choose a journal…</option>
            {choices.map((c) => <option key={keyOf(c)} value={keyOf(c)}>{c.name}</option>)}
          </select>
        </label>
        {journalsFailed && !journals && <p role="alert" className="muted">Couldn’t load your custom journals. Only built-in journals are listed.</p>}
        <label className={styles.field}>Archive file
          <input type="file" accept=".md,.markdown,.txt,.json,text/plain,text/markdown,application/json" onChange={(e) => void choose(e.target.files?.[0])} />
        </label>
        <label className={styles.field}>Or paste it here
          <textarea value={text} rows={6} spellCheck={false} placeholder={MARKDOWN_EXAMPLE}
            onChange={(e) => { setText(e.target.value); setFileName(null); setOutcome(null); }} />
        </label>
      </div>

      {outcome && (
        <p role={outcome.tone === "error" ? "alert" : "status"} className={outcome.tone === "error" ? styles.error : undefined}>
          {outcome.text} {outcome.journal && <Link href={hrefOf(outcome.journal)}>Open {outcome.journal.name}</Link>}
        </p>
      )}

      {parsed && (parsed.errors.length ? (
        <section className={styles.problems} role="alert" aria-label="Problems">
          <p>Fix these in {fileName ?? "the text"} before importing:</p>
          <ul>{parsed.errors.slice(0, 20).map((e, i) => <li key={i}>{e}</li>)}</ul>
          {parsed.errors.length > 20 && <p>…and {parsed.errors.length - 20} more.</p>}
        </section>
      ) : (
        <section aria-label="Preview" className={styles.preview}>
          <h2>Preview</h2>
          <p className="muted">
            {parsed.entries.length.toLocaleString("en-US")} {parsed.entries.length === 1 ? "entry" : "entries"}
            {fileName ? ` in ${fileName}` : ""}
            {repeats.size ? `, ${repeats.size} repeated in the file (skipped)` : ""}.
            {" "}Entries already in {journal?.name ?? "the journal"} are skipped too.
          </p>
          <div className={styles.tableWrap}>
            <table>
              <thead><tr><th>Date</th><th>Time</th><th>Title</th><th>Journal</th></tr></thead>
              <tbody>
                {parsed.entries.map((e, i) => (
                  <tr key={i} className={repeats.has(e) ? styles.repeat : undefined}>
                    <td className="num">{fmtDate(e.date)}</td>
                    <td className="num">{e.created_at ? new Date(e.created_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : "—"}</td>
                    <td>{e.title ?? <span className="faint">{e.body.split("\n")[0].slice(0, 60)}</span>}{repeats.has(e) && <span className="faint"> (repeat)</span>}</td>
                    <td>{journal?.name ?? <span className="faint">Choose above</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="btn btn-primary" disabled={!ready || busy} onClick={confirm}>
            {!journal ? "Choose a journal to import into" : busy ? "Importing…" : `Import ${toImport.toLocaleString("en-US")} ${toImport === 1 ? "entry" : "entries"} into ${journal.name}`}
          </button>
        </section>
      ))}
    </main>
  );
}
