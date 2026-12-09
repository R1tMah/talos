"use client";

import { useEffect, useRef, useState } from "react";
import { todayISO } from "@/lib/date";
import { copyText, ExportError, toCsv, type ExportOption, type ExportTab, type TabExport } from "@/lib/exportTab";
import { loadExport, type LiveTab } from "@/lib/exportLive";
import { Sheet } from "./FormSheet";
import { IconShare } from "./Icons";

const LIVE_TITLES: Record<LiveTab, string> = {
  nutrition: "Nutrition", leetcode: "LeetCode", callbacks: "Callbacks", content: "Content", journal: "Work Journal", personal: "Personal Journal", talos: "Talos Improvements",
  sysdesign: "System Design Mocks", aiassisted: "AI-Assisted Mocks",
};

/** Another tab the owner can add to this export (Weight's can include Lifts). Off until switched on. */
export interface ExportAddon {
  label: string;
  /** Names the second CSV: talos-<file>-<date>.csv. */
  file: ExportTab;
  /** Fetched only when switched on; null when the read fails. */
  load: () => Promise<TabExport | null>;
}

/** What a failed read says in the sheet: an ExportError's own words, or nothing to add. */
const failure = (e: unknown) => (e instanceof ExportError ? e.message : "");

/**
 * Header button that exports just this tab: the screen's rows (`source`), the full history
 * read from Supabase when the sheet opens (`live`), or the tab's own loader run when the
 * sheet opens (`load`, which reports progress: Chess reads chess.com month by month).
 */
export function ExportButton({
  tab, text, order = "newest first", variant = "icon", addon, option, ...from
}: {
  tab: ExportTab;
  /** "icon" for a header, "button" for a full-width Export button at the bottom of a screen. */
  variant?: "icon" | "button";
  /** Replaces the generated markdown for "Copy" (e.g. Weight's week-by-week log). */
  text?: string;
  /** How the rows are ordered, shown under the buttons. */
  order?: string;
  addon?: ExportAddon;
  /** A switch that swaps in a fuller export (Applications: job descriptions). Off each time the sheet opens. */
  option?: ExportOption;
} & (
  | { source: TabExport; live?: never; load?: never; title?: never }
  | { live: LiveTab; source?: never; load?: never; title?: never }
  | { load: (progress: (text: string) => void) => Promise<TabExport>; title: string; source?: never; live?: never }
)) {
  const given = from.source;
  const live = from.live;
  // The latest loader, read when the sheet opens, so a re-render doesn't restart the read.
  const loader = useRef(from.load);
  useEffect(() => {
    loader.current = from.load;
  });
  const loads = !!from.load;
  const [open, setOpen] = useState(false);
  const [copy, setCopy] = useState<"" | "Copied" | "Failed">("");
  const [fetched, setFetched] = useState<TabExport | "loading" | "failed" | null>(null);
  const [progress, setProgress] = useState("");
  const [failedWith, setFailedWith] = useState("");
  // Bumped by Retry to read again.
  const [attempt, setAttempt] = useState(0);
  const [include, setInclude] = useState(false);
  const [extra, setExtra] = useState<TabExport | "loading" | "failed" | null>(null);

  const toggleAddon = async () => {
    const on = !include;
    setInclude(on);
    if (!on || !addon || (extra && extra !== "failed")) return;
    setExtra("loading");
    setExtra((await addon.load().catch(() => null)) ?? "failed");
  };
  const added = include && extra && typeof extra === "object" ? extra : null;

  // The option (e.g. "Include job descriptions"): off by default, and read fresh every time
  // it's switched on. A read that finishes after the switch went off or the sheet closed
  // (a newer `optReq`) is dropped, so it can't fill in stale text later.
  const [optOn, setOptOn] = useState(false);
  const [opt, setOpt] = useState<TabExport | "loading" | "failed" | null>(null);
  const [optProgress, setOptProgress] = useState("");
  const [optFailedWith, setOptFailedWith] = useState("");
  const optReq = useRef(0);
  const toggleOption = async () => {
    const on = !optOn;
    const req = ++optReq.current;
    setOptOn(on);
    setOpt(on && option ? "loading" : null);
    setOptProgress("");
    setOptFailedWith("");
    if (!on || !option) return;
    const t = await option
      .load((text) => req === optReq.current && setOptProgress(text))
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
    if (!open || !(live || loads)) return;
    let current = true;
    setFetched("loading");
    setProgress("");
    setFailedWith("");
    (live ? loadExport(live) : loader.current!((text) => current && setProgress(text))).then(
      (t) => current && setFetched(t),
      (e: unknown) => current && (setFailedWith(failure(e)), setFetched("failed")),
    );
    return () => {
      current = false;
    };
  }, [open, live, loads, attempt]);

  const base = given ?? (fetched && typeof fetched === "object" ? fetched : undefined);
  // With the option on, only its fuller export is used; until it loads (or if it fails) nothing is exported.
  const source = optOn ? (opt && typeof opt === "object" ? opt : undefined) : base;
  // With the option on, only its export matters; otherwise the tab's own read.
  const waiting = (optOn ? !source : (!!live || loads) && !base) || (include && extra === "loading");
  const title = source?.title ?? base?.title ?? (live ? LIVE_TITLES[live] : from.title ?? "");
  const count = source?.rows.length ?? 0;
  const markdown = () => copyText(source, text, added);
  const csv = () => (source ? toCsv(source) : "");

  const copyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(markdown());
      setCopy("Copied");
    } catch {
      setCopy("Failed");
    }
    setTimeout(() => setCopy(""), 2000);
  };

  const save = (body: string, name: ExportTab) => {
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
    save(csv(), tab);
    if (added && addon) setTimeout(() => save(toCsv(added), addon.file), 300);
  };

  return (
    <>
      {variant === "button" ? (
        <button type="button" className="btn" style={{ width: "100%" }} onClick={() => setOpen(true)}>
          <IconShare size={16} /> Export {title}
        </button>
      ) : (
        <button type="button" className="icon-btn" aria-label={`Export ${title}`} onClick={() => setOpen(true)}>
          <IconShare />
        </button>
      )}
      {open && (
        <Sheet title={`Export ${title}`} onClose={close}>
          {option && (
            <div className="card list" style={{ marginBottom: "var(--s-3)" }}>
              <div className="row">
                <span className="row-label">Include {option.label}</span>
                <button type="button" role="switch" className="switch" aria-checked={optOn} aria-label={`Include ${option.label}`} onClick={toggleOption} />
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
              <span style={{ color: "var(--danger)" }}>{optFailedWith || <>Couldn&rsquo;t load {option?.label}.</>} Switch it off and on to retry.</span>
            ) : !optOn && fetched === "failed" ? (
              <span style={{ color: "var(--danger)" }}>
                {failedWith || "Failed"}
                {loads && (
                  <>
                    {" "}
                    <button type="button" className="btn btn-sm" onClick={() => setAttempt((n) => n + 1)}>
                      Retry
                    </button>
                  </>
                )}
              </span>
            ) : waiting ? (
              (optOn ? optProgress : progress) || "Loading…"
            ) : (
              `${count} ${count === 1 ? "entry" : "entries"}, ${order}`
            )}
            {include && extra === "failed" && <span style={{ color: "var(--danger)" }}> · Couldn&rsquo;t load {addon?.label}</span>}
            {added && ` · plus ${added.rows.length} ${addon?.label} ${added.rows.length === 1 ? "row" : "rows"}`}
          </p>
        </Sheet>
      )}
    </>
  );
}
