"use client";

import { useEffect, useRef, useState } from "react";
import { todayISO } from "@/lib/date";
import { copyText, ExportError, toCsv, type TabExport } from "@/lib/exportTab";
import { EXPORTS, type ExportKey } from "@/lib/exports";
import type { ExportDef } from "@/lib/exports/ExportDef";
import { PrivateLockedError } from "@/lib/privateJournals/PrivateLockedError";
import { Sheet } from "./FormSheet";
import { UnlockToExport } from "./UnlockToExport";
import { IconShare } from "./Icons";
import { useInGroup } from "@/lib/useInGroup";

type Loaded = Awaited<ReturnType<ExportDef["load"]>>;

/** What a failed read says in the sheet: an ExportError's or a lock's own words, or nothing to add. */
const failure = (e: unknown) => (e instanceof ExportError || e instanceof PrivateLockedError ? e.message : "");

/**
 * Header button that exports just this tab, everything about it from its definition in
 * lib/exports: the sheet reads the tab's whole history when it opens, whatever the screen
 * has loaded.
 */
export function ExportButton({ tab, def, variant = "icon" }: {
  tab?: ExportKey;
  def?: ExportDef;
  /** "icon" for a header, "button" for a full-width Export button at the bottom of a screen. */
  variant?: "icon" | "button";
}) {
  const inGroup = useInGroup();
  const resolved: ExportDef = def ?? EXPORTS.find((e) => e.key === tab)!;
  const { addon, option, order, label: title } = resolved;
  const [open, setOpen] = useState(false);
  const [copy, setCopy] = useState<"" | "Copied" | "Failed">("");
  const [fetched, setFetched] = useState<Loaded | "loading" | "failed" | null>(null);
  const [progress, setProgress] = useState("");
  const [failedWith, setFailedWith] = useState("");
  const [locked, setLocked] = useState(false);
  // Bumped by Retry to read again.
  const [attempt, setAttempt] = useState(0);
  const [include, setInclude] = useState(false);
  const [extra, setExtra] = useState<TabExport | "loading" | "failed" | null>(null);

  const toggleAddon = async () => {
    const on = !include;
    setInclude(on);
    if (!on || !addon || (extra && extra !== "failed")) return;
    setExtra("loading");
    setExtra((await addon.load({}).then((l) => l.table, () => null)) ?? "failed");
  };
  const added = include && extra && typeof extra === "object" ? extra : null;

  // The option (e.g. "Include job descriptions"): off by default, and read fresh every time
  // it's switched on. A read that finishes after the switch went off or the sheet closed
  // (a newer `optReq`) is dropped, so it can't fill in stale text later.
  const [optOn, setOptOn] = useState(false);
  const [opt, setOpt] = useState<Loaded | "loading" | "failed" | null>(null);
  const [optProgress, setOptProgress] = useState("");
  const [optFailedWith, setOptFailedWith] = useState("");
  const optReq = useRef(0);
  const toggleOption = async () => {
    const on = !optOn;
    const req = ++optReq.current;
    setOptOn(on);
    setOpt(on ? "loading" : null);
    setOptProgress("");
    setOptFailedWith("");
    if (!on) return;
    const t = await resolved
      .load({ option: true, progress: (text) => req === optReq.current && setOptProgress(text) })
      .catch((e: unknown) => (req === optReq.current && setOptFailedWith(failure(e)), null));
    if (req === optReq.current) setOpt(t ?? "failed");
  };
  const close = () => {
    optReq.current++;
    setOpen(false);
    setOptOn(false);
    setOpt(null);
  };

  useEffect(() => {
    if (!open) return;
    let current = true;
    setFetched("loading");
    setProgress("");
    setFailedWith("");
    setLocked(false);
    resolved.load({ progress: (text) => current && setProgress(text) }).then(
      (t) => current && setFetched(t),
      (e: unknown) => current && (setFailedWith(failure(e)), setLocked(e instanceof PrivateLockedError), setFetched("failed")),
    );
    return () => {
      current = false;
    };
  }, [open, resolved, attempt]);

  const base = fetched && typeof fetched === "object" ? fetched : undefined;
  // With the option on, only its fuller export is used; until it loads (or if it fails) nothing is exported.
  const source = optOn ? (opt && typeof opt === "object" ? opt : undefined) : base;
  const waiting = !source || (include && extra === "loading");
  const count = source?.table.rows.length ?? 0;
  const markdown = () => (source ? copyText(source.table, source.text, added) : "");
  const csv = () => (source ? toCsv(source.table) : "");

  const copyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(markdown());
      setCopy("Copied");
    } catch {
      setCopy("Failed");
    }
    setTimeout(() => setCopy(""), 2000);
  };

  const save = (body: string, name: string) => {
    // Leading BOM so Excel and Numbers read non-ASCII text correctly.
    const blob = new Blob(["﻿" + body], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `talos-${name}-${todayISO()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  // The added tab has different columns, so it's its own file rather than more rows.
  const downloadCsv = () => {
    save(csv(), resolved.key);
    if (added && addon) setTimeout(() => save(toCsv(added), addon.key), 300);
  };

  return (
    <>
      {variant === "button" ? (
        <button type="button" className="btn" style={{ width: "100%" }} onClick={() => setOpen(true)}>
          <IconShare size={16} /> Export {title}
        </button>
      ) : (
        <button type="button" className={inGroup ? "btn" : "icon-btn"} aria-label={`Export ${title}`} onClick={() => setOpen(true)}>
          <IconShare />{inGroup && " Export"}
        </button>
      )}
      {open && (
        <Sheet portal={inGroup} title={`Export ${title}`} onClose={close}>
          {option && (
            <div className="card list" style={{ marginBottom: "var(--s-3)" }}>
              <div className="row">
                <span className="row-label">Include {option}</span>
                <button type="button" role="switch" className="switch" aria-checked={optOn} aria-label={`Include ${option}`} onClick={toggleOption} />
              </div>
            </div>
          )}
          {addon && (
            <div className="card list" style={{ marginBottom: "var(--s-3)" }}>
              <div className="row">
                <span className="row-label">Include {addon.label}</span>
                <button type="button" role="switch" className="switch" aria-checked={include} aria-label={`Include ${addon.label}`} onClick={toggleAddon} />
              </div>
            </div>
          )}
          {locked && !optOn && fetched === "failed" ? (
            <UnlockToExport onUnlocked={() => setAttempt((n) => n + 1)} />
          ) : (
          <>
          <div className="card list">
            <button type="button" className="row" onClick={copyMarkdown} disabled={waiting}>
              <span className="row-label">Copy as markdown</span>
              <span className="row-value" style={{ color: copy === "Failed" ? "var(--danger)" : copy ? "var(--accent)" : undefined }}>
                {copy || "Clipboard"}
              </span>
            </button>
            <button type="button" className="row" onClick={downloadCsv} disabled={waiting}>
              <span className="row-label">Download CSV</span>
              <span className="row-value">{added ? "2 spreadsheets" : "Spreadsheet"}</span>
            </button>
          </div>
          <p className="faint num" style={{ fontSize: "var(--t-xs)", margin: "var(--s-3) var(--s-1) 0" }}>
            {optOn && opt === "failed" ? (
              <span style={{ color: "var(--danger)" }}>{optFailedWith || <>Couldn&rsquo;t load {option}.</>} Switch it off and on to retry.</span>
            ) : !optOn && fetched === "failed" ? (
              <span style={{ color: "var(--danger)" }}>
                {failedWith || "Failed"}{" "}
                <button type="button" className="btn btn-sm" onClick={() => setAttempt((n) => n + 1)}>
                  Retry
                </button>
              </span>
            ) : waiting ? (
              (optOn ? optProgress : progress) || "Loading…"
            ) : (
              `${count} ${count === 1 ? "entry" : "entries"}, ${order}`
            )}
            {include && extra === "failed" && <span style={{ color: "var(--danger)" }}> · Couldn&rsquo;t load {addon?.label}</span>}
            {added && ` · plus ${added.rows.length} ${addon?.label} ${added.rows.length === 1 ? "row" : "rows"}`}
          </p>
          </>
          )}
        </Sheet>
      )}
    </>
  );
}
