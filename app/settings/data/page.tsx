"use client";

import { useState } from "react";
import { ApplicationsImport } from "@/components/ApplicationsImport";
import { BackupRow } from "@/components/BackupRow";
import { CopyContextRows } from "@/components/CopyContextRows";
import { SettingsRow } from "@/components/SettingsRow";
import { ScreenHeader } from "@/components/ui";
import { copyPromise } from "@/lib/copyPromise";
import { buildReviewPacket } from "@/lib/reviewPacket";

/** Settings > Data: Markdown exports, review packet copy, the owner's context copies, JSON backup, and CSV import. */
export default function DataSettingsPage() {
  const [copy, setCopy] = useState<"" | "Copying…" | "Copied" | "Failed">("");
  const [importing, setImporting] = useState(false);

  const exportPacket = async () => {
    setCopy("Copying…");
    try {
      await copyPromise(buildReviewPacket());
      setCopy("Copied");
    } catch {
      setCopy("Failed");
    }
    setTimeout(() => setCopy(""), 2000);
  };

  return (
    <main className="screen">
      <ScreenHeader title="Data" back="/settings" />
      <div className="card list">
        <SettingsRow label="Export trackers" value="Markdown" href="/settings/export" />
        <button type="button" className="row" onClick={exportPacket}>
          <span className="row-label">Export review packet</span>
          <span className="row-value" style={{ color: copy === "Failed" ? "var(--danger)" : copy ? "var(--accent)" : undefined }}>
            {copy || "Copy markdown"}
          </span>
        </button>
        <CopyContextRows />
        <BackupRow />
        <button type="button" className="row" onClick={() => setImporting(true)}>
          <span className="row-label">Import applications</span>
          <span className="row-value">CSV</span>
        </button>
      </div>
      {importing && <ApplicationsImport onClose={() => setImporting(false)} />}
    </main>
  );
}
