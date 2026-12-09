"use client";

import { useState } from "react";
import { readBackup, type BackupTable } from "@/lib/backup";
import { backupFile } from "@/lib/backupFile";
import { todayISO } from "@/lib/date";

type Rows = Map<BackupTable, Record<string, unknown>[] | null>;

function download(rows: Rows) {
  const out = backupFile(rows, new Date(), process.env.TALOS_LATEST_MIGRATION);
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `talos-backup-${todayISO()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/**
 * Settings > Data > Download backup. A table whose read fails is named, with Retry and
 * "Download without them"; the file never leaves one out silently.
 */
export function BackupRow() {
  const [reading, setReading] = useState(false);
  const [partial, setPartial] = useState<Rows | null>(null);
  const failed = partial ? [...partial].filter(([, r]) => !r).map(([t]) => t) : [];

  const read = async (tables?: BackupTable[]) => {
    setReading(true);
    const got = await readBackup(tables);
    const rows: Rows = new Map([...(partial && tables ? partial : []), ...got]);
    setReading(false);
    if ([...rows.values()].some((r) => !r)) return setPartial(rows);
    setPartial(null);
    download(rows);
  };

  return (
    <>
      <button type="button" className="row" onClick={() => read()} disabled={reading}>
        <span className="row-label">Download backup</span>
        <span className="row-value" style={{ color: failed.length ? "var(--danger)" : undefined }}>
          {reading ? "Preparing…" : failed.length ? "Failed" : "JSON"}
        </span>
      </button>
      {partial && failed.length > 0 && !reading && (
        <p role="alert" className="muted" style={{ margin: 0, padding: "var(--s-2) var(--s-3)", fontSize: "var(--t-xs)" }}>
          <span style={{ color: "var(--danger)" }}>Couldn&rsquo;t read {failed.join(", ")}.</span>{" "}
          <button type="button" className="btn btn-sm" onClick={() => read(failed)}>
            Retry
          </button>{" "}
          {failed.length < partial.size && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                download(partial);
                setPartial(null);
              }}
            >
              Download without them
            </button>
          )}
        </p>
      )}
    </>
  );
}
