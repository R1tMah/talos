"use client";

// Import applications from a CSV, from Settings > Data or the Applications tab: paste the
// spreadsheet (or choose the file), confirm which column is which, see every row with why any
// is skipped or may already be there, choose what to do with ones already there, then Import.
// One Undo takes it back.
// Checked by code only (lib/applicationsImport.ts), and again by import_applications.

import { useEffect, useMemo, useState } from "react";
import { announceImport } from "@/lib/announceImport";
import { appliedStatus } from "@/lib/applicationStatuses";
import { applicationsImport } from "@/lib/applicationsImport";
import { applicationsImportApi } from "@/lib/applicationsImportData";
import type { DuplicateCandidate } from "@/lib/capture/DuplicateCandidate";
import { downloadText } from "@/lib/downloadText";
import { importDuplicateText } from "@/lib/importDuplicateText";
import { importExampleCsv } from "@/lib/importExampleCsv";
import { guessImportColumns, type ImportColumns, type ImportField } from "@/lib/guessImportColumns";
import { IMPORT_MAX_BYTES, readImportText } from "@/lib/readImportText";
import { liveNames } from "@/lib/ownerLists";
import { dataChanged } from "@/lib/undo";
import { useOwnerList } from "@/lib/useOwnerList";
import { Sheet } from "./FormSheet";
import { Segmented } from "./ui";

const FIELDS: { field: ImportField; label: string; required: boolean }[] = [
  { field: "company", label: "Company", required: true },
  { field: "position", label: "Position", required: true },
  { field: "date", label: "Applied date", required: true },
  { field: "status", label: "Status", required: false },
  { field: "link", label: "Link", required: false },
];

// Thousands of rows would make the sheet slow to draw; the counts always cover every row.
const SHOWN = 300;

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export function ApplicationsImport({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  const [settled, setSettled] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [columns, setColumns] = useState<ImportColumns | null>(null);
  const [keys, setKeys] = useState<DuplicateCandidate[] | null | "failed">(null);
  const [duplicates, setDuplicates] = useState<"skip" | "replace" | null>(null);
  const [onlySkipped, setOnlySkipped] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { list: statuses, loaded: statusesLoaded } = useOwnerList("status");
  const appliedName = appliedStatus(statuses);
  const [exampleCopied, setExampleCopied] = useState(false);
  const copyExample = () =>
    navigator.clipboard.writeText(importExampleCsv(appliedName)).then(() => setExampleCopied(true), () => setExampleCopied(false));

  const loadKeys = () => {
    setKeys(null);
    applicationsImportApi.existing().then((k) => setKeys(k ?? "failed"));
  };
  useEffect(loadKeys, []);

  // Re-read a moment after typing stops.
  useEffect(() => {
    const t = setTimeout(() => setSettled(text), 250);
    return () => clearTimeout(t);
  }, [text]);

  const read = useMemo(() => (settled.trim() ? readImportText(settled) : null), [settled]);
  const table = read && "header" in read ? read : null;
  const headerSig = table ? JSON.stringify(table.header) : "";
  // A new header means a new guess; the person's choices stand while only the rows change.
  useEffect(() => {
    setColumns(table ? guessImportColumns(table.header) : null);
    setDuplicates(null);
  }, [headerSig]);

  const mapped = !!columns && FIELDS.every((f) => !f.required || columns[f.field] != null);
  const preview = useMemo(
    () => (table && columns && mapped && Array.isArray(keys) && statusesLoaded ? applicationsImport(table.rows, columns, statuses, keys) : null),
    [table, columns, mapped, keys, statuses, statusesLoaded],
  );
  const toImport = preview ? (duplicates === "skip" ? preview.ok.length - preview.existing : preview.ok.length) : 0;
  const shown = preview ? (onlySkipped ? preview.rows.filter((r) => r.error) : preview.rows) : [];
  const canImport = !!preview && preview.ok.length > 0 && (preview.existing === 0 || duplicates != null) && toImport > 0 && !busy;

  const submit = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    const r = await applicationsImportApi.run(preview.ok, duplicates ?? "skip");
    setBusy(false);
    if (r.status !== "saved") return setError(r.detail);
    dataChanged();
    onClose();
    announceImport(r);
  };

  return (
    <Sheet title="Import applications" onClose={onClose}>
      <p className="faint" style={{ fontSize: "var(--t-sm)", margin: "0 0 var(--s-2)" }}>
        Applications you&rsquo;ve already sent, from a spreadsheet or another tracker: choose its CSV, or copy the cells and paste them here. Up to
        5,000 rows. To save a job you haven&rsquo;t applied to yet, use Add opportunity instead.
      </p>
      <details className="import-columns">
        <summary>What columns it takes</summary>
        <p>The first row names the columns, in any order. Other columns are ignored.</p>
        <ul>
          <li><strong>Company</strong>: required. Also read from Employer or Organization.</li>
          <li><strong>Position</strong>: required. Also Role, Title or Job.</li>
          <li><strong>Date applied</strong>: required, as 2026-11-02 or 11/2/2026. Also Date or Applied on.</li>
          <li><strong>Status</strong>: optional, one of yours ({liveNames(statuses).join(", ") || appliedName}); blank is {appliedName}. Also Stage.</li>
          <li><strong>Link</strong>: optional, the posting&rsquo;s address. Also URL or Posting.</li>
        </ul>
        <p>You can change which column is which after pasting.</p>
        <span style={{ display: "flex", gap: "var(--s-2)", flexWrap: "wrap" }}>
          <button type="button" className="btn btn-sm" onClick={copyExample}>{exampleCopied ? "Copied" : "Copy example"}</button>
          <button type="button" className="btn btn-sm" onClick={() => downloadText("talos-applications-example.csv", importExampleCsv(appliedName), "text/csv")}>
            Download example
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => (setText(importExampleCsv(appliedName)), setFileName(null))}>
            Paste it here
          </button>
        </span>
      </details>
      <label className="input file-pick" style={{ marginBottom: "var(--s-2)" }}>
        <span className="btn btn-sm">Choose CSV</span>
        <span className={`file-pick-name${fileName ? "" : " faint"}`}>{fileName ?? "or paste below"}</span>
        <input
          className="visually-hidden"
          type="file"
          accept=".csv,.tsv,text/csv,text/tab-separated-values,text/plain"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setFileError(null);
            // Checked before reading, so a huge file is never loaded.
            if (f.size > IMPORT_MAX_BYTES) return setFileError("That file is over 1 MB. Split it into smaller files.");
            setFileName(f.name);
            const t = await f.text();
            setText(t);
            setSettled(t);
          }}
        />
      </label>
      <textarea
        className="input"
        rows={5}
        value={text}
        placeholder={"Company,Position,Date applied,Status,Link\nCity Hospital,Registered Nurse,2026-11-02,Applied,https://…"}
        onChange={(e) => {
          setFileName(null);
          setFileError(null);
          setText(e.target.value);
        }}
        style={{ fontFamily: "var(--font-mono, ui-monospace, monospace)", fontSize: "var(--t-xs)" }}
      />

      {(fileError || (read && "error" in read)) && (
        <p role="alert" className="liftoff-errors">{fileError ?? (read as { error: string }).error}</p>
      )}

      {table && columns && (
        <>
          <h3 className="import-head">Columns</h3>
          <div className="form">
            {FIELDS.map((f) => (
              <label key={f.field} className="field">
                <span className="field-label">
                  <span className="label">{f.label}</span>
                  {!f.required && <span className="inf">optional</span>}
                </span>
                <select
                  className="input"
                  value={columns[f.field] ?? ""}
                  onChange={(e) => (setColumns({ ...columns, [f.field]: e.target.value === "" ? null : Number(e.target.value) }), setDuplicates(null))}
                >
                  <option value="">{f.required ? "Choose a column" : "Not in the file"}</option>
                  {table.header.map((h, i) => (
                    <option key={i} value={i}>{h || `Column ${i + 1}`}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          {!mapped && <p className="faint" style={{ fontSize: "var(--t-sm)" }}>Choose the company, position and applied date columns.</p>}
        </>
      )}

      {mapped && keys === "failed" && (
        <p role="alert" className="liftoff-errors">
          Couldn&rsquo;t read your applications to check for ones already there.{" "}
          <button type="button" className="btn btn-sm" onClick={loadKeys}>Retry</button>
        </p>
      )}
      {mapped && keys !== "failed" && !preview && <p className="faint" style={{ fontSize: "var(--t-sm)" }}>Checking…</p>}

      {preview && (
        <>
          <h3 className="import-head">Preview</h3>
          <p className="num" style={{ fontSize: "var(--t-sm)", margin: "0 0 var(--s-2)" }}>
            {toImport.toLocaleString("en-US")} to import · {preview.skipped.toLocaleString("en-US")} skipped
            {duplicates === "skip" && preview.existing ? ` · ${preview.existing.toLocaleString("en-US")} already there` : ""}
          </p>
          {preview.skipped > 0 && (
            <label className="faint" style={{ fontSize: "var(--t-sm)", display: "flex", gap: 6, alignItems: "center", marginBottom: "var(--s-2)" }}>
              <input type="checkbox" checked={onlySkipped} onChange={(e) => setOnlySkipped(e.target.checked)} /> Only skipped rows
            </label>
          )}
          <ol className="import-preview" aria-label="Rows">
            {shown.slice(0, SHOWN).map((r) => (
              <li key={r.line} className={r.error ? "bad" : undefined}>
                <span className="faint num">{r.line}</span>
                <span className="import-what">
                  <span className="cell-main">{r.company || "—"}</span>
                  <span className="cell-sub">{r.position || "—"}</span>
                </span>
                <span className="import-meta">
                  {r.error ? (
                    <span className="import-error">{r.error}</span>
                  ) : (
                    <>
                      <span className="num">{r.date}</span>
                      <span className="faint">{r.status ?? "Applied"}{r.link ? " · link" : ""}{r.existing ? " · already there" : ""}</span>
                      {!r.existing && r.duplicate && <span className="import-flag">{importDuplicateText(r.duplicate)}</span>}
                    </>
                  )}
                </span>
              </li>
            ))}
          </ol>
          {shown.length > SHOWN && <p className="faint" style={{ fontSize: "var(--t-xs)" }}>Showing the first {SHOWN} of {shown.length.toLocaleString("en-US")} rows.</p>}

          {preview.existing > 0 && (
            <div style={{ marginTop: "var(--s-3)" }}>
              <p style={{ fontSize: "var(--t-sm)", margin: "0 0 var(--s-2)" }}>
                {plural(preview.existing, "row matches an application you already have", "rows match applications you already have")} (same company and position).
              </p>
              <Segmented
                options={[
                  { value: "skip", label: "Skip all" },
                  { value: "replace", label: "Replace all" },
                ]}
                value={duplicates ?? ("" as "skip")}
                onChange={setDuplicates}
              />
              {duplicates === "replace" && (
                <p className="faint" style={{ fontSize: "var(--t-xs)", margin: "var(--s-2) 0 0" }}>
                  Replacing sets their applied date and status, and their link where the file gives one.
                </p>
              )}
            </div>
          )}
        </>
      )}
      {error && <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)" }}>{error}</p>}

      <div className="sheet-actions">
        <button type="button" className="btn btn-primary" disabled={!canImport} onClick={submit}>
          {busy ? "Importing…" : toImport ? `Import ${plural(toImport, "application", "applications")}` : "Import"}
        </button>
      </div>
    </Sheet>
  );
}
