"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import type { CustomJournal } from "@/lib/journals";
import { journalsApi } from "@/lib/journalsData";

/** Confirms soft-deleting a custom journal. Past entries stay in history and Undo restores it. */
export function DeleteJournalSheet({
  journal,
  onDeleted,
  onClose,
}: {
  journal: CustomJournal;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await journalsApi.remove(journal.id);
    setBusy(false);
    if (res.status === "saved" || res.status === "not_found") {
      onDeleted();
      return;
    }
    setError("Failed.");
  };

  return (
    <Sheet title={`Delete ${journal.name}?`} onClose={onClose}>
      <p className="muted" style={{ fontSize: "var(--t-sm)", margin: 0 }}>
        It leaves your Journals list and chat or Claude won&rsquo;t log to it. Existing entries stay in your history, and Undo brings it back.
      </p>
      {error && (
        <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: "var(--s-2) 0 0" }}>
          {error}
        </p>
      )}
      <div className="sheet-actions">
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={remove}>
          Delete
        </button>
      </div>
    </Sheet>
  );
}
