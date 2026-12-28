"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScreenHeader } from "@/components/ui";
import { UnlockToExport } from "@/components/UnlockToExport";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { todayISO } from "@/lib/date";
import { assembleExport, loadSection, planExport, type Job, type JobResult } from "@/lib/exportAll";
import { customJournalExport } from "@/lib/customJournalExport";
import { EXPORTS } from "@/lib/exports";
import type { ExportDef } from "@/lib/exports/ExportDef";
import { useFeatures } from "@/lib/features/useFeatures";
import { useJournals } from "@/lib/journalsData";
import { PrivateLockedError } from "@/lib/privateJournals/PrivateLockedError";
import { shownExports } from "@/lib/shownExports";
import { useDataChanged } from "@/lib/undo";
import { useIsOwner } from "@/lib/useIsOwner";

// Per device, like the theme: the usual case is open, press Copy.
const PICKED_KEY = "talos.export.picked";

const plural = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const roughChars = (n: number) => (n < 1000 ? plural(n, "character", "characters") : `about ${Math.round(n / 1000).toLocaleString()}k characters`);

/** Settings > Export: tick tabs, then copy or download all their exports as one markdown document. */
export default function ExportAllPage() {
  const tabs = useArchivedTabs();
  const features = useFeatures();
  const owner = useIsOwner();
  const { rows: customJournalRows } = useJournals();
  const shown = useMemo(() => {
    const base: ExportDef[] = [...shownExports(features, owner)];
    const customDefs = (customJournalRows ?? []).map(customJournalExport);
    if (!customDefs.length) return base;
    const afterJournals = base.findLastIndex((e) => e.group === "Journals");
    const insertAt = afterJournals >= 0 ? afterJournals + 1 : base.length;
    base.splice(insertAt, 0, ...customDefs);
    return base;
  }, [features, owner, customJournalRows]);
  // If archived tabs can't be read, offer every tab (as chat's chips do) rather than wait forever.
  const archived = tabs.archived ?? (tabs.failed ? new Set<never>() : null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  // Off each time, as on the tab's own sheet.
  const [options, setOptions] = useState<Set<string>>(new Set());
  const [results, setResults] = useState<Record<string, JobResult>>({});
  // Failed sections the owner chose to leave out ("Copy without them"); any other failure blocks Copy.
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [copy, setCopy] = useState<"" | "Copied" | "Failed">("");
  // Sections that failed only because this device hasn't unlocked private journals.
  const [locked, setLocked] = useState<Set<string>>(new Set());

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PICKED_KEY) ?? "[]") as string[];
      const known = new Set([...EXPORTS.map((e) => e.key as string), ...(customJournalRows ?? []).map((j) => `journal-${j.id}`)]);
      setPicked(new Set(saved.filter((k) => known.has(k))));
    } catch {}
  }, [customJournalRows]);

  const pick = (next: Set<string>) => {
    setPicked(next);
    try {
      localStorage.setItem(PICKED_KEY, JSON.stringify([...next]));
    } catch {}
  };
  const toggle = (k: string) => {
    const next = new Set(picked);
    if (!next.delete(k)) next.add(k);
    pick(next);
  };
  const toggleOption = (k: string) => {
    const next = new Set(options);
    if (!next.delete(k)) next.add(k);
    setOptions(next);
  };

  const available = useMemo(() => shown.filter((e) => !(e.archive && archived?.has(e.archive))), [shown, archived]);
  // An archived tab stays remembered but isn't exported until it's shown again.
  const live = useMemo(() => new Set(available.filter((e) => picked.has(e.key)).map((e) => e.key)), [available, picked]);
  const jobs = useMemo(() => (archived ? planExport(live, options, available) : []), [archived, live, options, available]);

  // Bumped when loaded sections go stale, so a read started before then can't land after.
  const generation = useRef(0);
  const run = useCallback((job: Job) => {
    const gen = generation.current;
    const land = (v: JobResult) => gen === generation.current && setResults((r) => ({ ...r, [job.id]: v }));
    setResults((r) => ({ ...r, [job.id]: "loading" }));
    setLocked((l) => (l.has(job.id) ? new Set([...l].filter((id) => id !== job.id)) : l));
    loadSection(job.entry, job.options).then(land, (e: unknown) => {
      if (gen === generation.current && e instanceof PrivateLockedError) setLocked((l) => new Set(l).add(job.id));
      land("failed");
    });
  }, []);

  useEffect(() => {
    for (const j of jobs) if (!results[j.id]) run(j);
  }, [jobs, results, run]);

  // A write anywhere (or an undo) makes loaded sections stale.
  useDataChanged(
    useCallback(() => {
      generation.current++;
      setResults({});
      setSkip(new Set());
      setLocked(new Set());
    }, []),
  );

  const retry = (failed: Job[]) => {
    setSkip(new Set());
    failed.forEach(run);
  };

  const date = todayISO();
  const doc = assembleExport(jobs, results, date, skip);
  const ready = doc.status === "ready" && doc.sections > 0 ? doc : null;
  const failedLocked = doc.status === "failed" ? doc.failed.filter((j) => locked.has(j.id)) : [];
  const failedOther = doc.status === "failed" ? doc.failed.filter((j) => !locked.has(j.id)) : [];

  const copyAll = async () => {
    if (!ready) return;
    try {
      await navigator.clipboard.writeText(ready.text);
      setCopy("Copied");
    } catch {
      setCopy("Failed");
    }
    setTimeout(() => setCopy(""), 2000);
  };

  const download = () => {
    if (!ready) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([ready.text], { type: "text/markdown" }));
    a.download = `talos-export-${date}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const groups = [...new Set(shown.map((e) => e.group))];

  const copyRow = (
    <button type="button" className="row" onClick={copyAll} disabled={!ready}>
      <span className="row-label">Copy as markdown</span>
      <span className="row-value" style={{ color: copy === "Failed" ? "var(--danger)" : copy ? "var(--accent)" : undefined }}>
        {copy || "Clipboard"}
      </span>
    </button>
  );

  return (
    <main className="screen">
      <ScreenHeader title="Export" back="/settings/data" />
      <p className="faint" style={{ fontSize: "var(--t-sm)", margin: 0 }}>
        Pick trackers to copy as one markdown document. Each tracker reads the same as its own Export.
      </p>

      {owner === true && <div className="card list">{copyRow}</div>}

      <div className="card list">
        <div className="row">
          <span className="row-label">{plural(live.size, "tracker", "trackers")} picked</span>
          <button type="button" className="btn btn-sm" disabled={!archived} onClick={() => pick(new Set(available.map((e) => e.key)))}>
            Select all
          </button>
          <button type="button" className="btn btn-sm" disabled={!picked.size} onClick={() => pick(new Set())}>
            Clear
          </button>
        </div>
      </div>

      {groups.map((g) => (
        <Fragment key={g}>
          <span className="label group-title">{g}</span>
          <div className="card list">
            {shown.filter((e) => e.group === g).map((e) => {
              const off = !!(e.archive && archived?.has(e.archive));
              const on = live.has(e.key);
              return (
                <Fragment key={e.key}>
                  <div className="row" style={off ? { opacity: 0.6 } : undefined}>
                    <span className="row-label">{e.label}</span>
                    {off && <span className="row-value">Hidden</span>}
                    <button
                      type="button"
                      role="switch"
                      className="switch"
                      aria-checked={on}
                      aria-label={`Export ${e.label}`}
                      disabled={!archived || off}
                      onClick={() => toggle(e.key)}
                    />
                  </div>
                  {on && e.option && (
                    <div className="row">
                      <span className="row-label" style={{ paddingLeft: "var(--s-4)" }}>Include {e.option}</span>
                      <button
                        type="button"
                        role="switch"
                        className="switch"
                        aria-checked={options.has(e.key)}
                        aria-label={`Include ${e.option}`}
                        onClick={() => toggleOption(e.key)}
                      />
                    </div>
                  )}
                </Fragment>
              );
            })}
          </div>
        </Fragment>
      ))}

      {failedLocked.length > 0 && <UnlockToExport onUnlocked={() => retry(failedLocked)} />}

      <div className="card list">
        {owner === false && copyRow}
        <button type="button" className="row" onClick={download} disabled={!ready}>
          <span className="row-label">Download</span>
          <span className="row-value">talos-export-{date}.md</span>
        </button>
      </div>
      <div className="faint num" role="status" style={{ fontSize: "var(--t-xs)", margin: "calc(-1 * var(--s-2)) var(--s-1) 0" }}>
        {!archived || !jobs.length ? (
          archived ? "Pick at least one tracker." : "Loading…"
        ) : doc.status === "loading" ? (
          `Loading ${doc.done + 1} of ${doc.total}…`
        ) : doc.status === "failed" ? (
          <span style={{ color: "var(--danger)" }}>
            {failedLocked.length > 0 && <>Locked: {failedLocked.map((j) => j.label).join(", ")}. Unlock above to include them.{" "}</>}
            {failedOther.length > 0 && (
              <>
                Couldn&rsquo;t load {failedOther.map((j) => j.label).join(", ")}.{" "}
                <button type="button" className="btn btn-sm" onClick={() => retry(failedOther)}>
                  Retry
                </button>{" "}
              </>
            )}
            {doc.failed.length < jobs.length && (
              <button type="button" className="btn btn-sm" onClick={() => setSkip(new Set(doc.failed.map((j) => j.id)))}>
                Copy without them
              </button>
            )}
          </span>
        ) : ready ? (
          `${plural(ready.entries, "entry", "entries")} in ${plural(ready.sections, "section", "sections")}, ${roughChars(ready.text.length)}${
            ready.sections < jobs.length ? `, leaving out ${plural(jobs.length - ready.sections, "section that", "sections that")} failed` : ""
          }`
        ) : null}
      </div>
    </main>
  );
}
