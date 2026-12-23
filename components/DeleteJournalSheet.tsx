"use client";

import { useState } from "react";
import { useIsOwner } from "@/lib/useIsOwner";
import { Sheet } from "@/components/FormSheet";
import type { CustomJournal } from "@/lib/journals";
import { journalsApi, useJournals } from "@/lib/journalsData";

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
  const [destination, setDestination] = useState("uncategorized");
  const { rows } = useJournals();
  const owner = useIsOwner();

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const removed = await journalsApi.refileAndRemove(journal.id, destination);
    setBusy(false);
    if (removed) {
      onDeleted();
      return;
    }
    setError("Couldn’t delete the category and refile its entries.");
  };

  return (
    <Sheet title={`Delete ${journal.name}?`} onClose={onClose}>
      <p className="muted" style={{ fontSize: "var(--t-sm)", margin: 0 }}>
        Choose where to file the entries in this category before deleting it. Undo restores the category and its entries.
      </p>
      <label>
        File entries under
        <select value={destination} disabled={busy} onChange={(event) => setDestination(event.target.value)}>
          <option value="uncategorized">Uncategorized</option>
          <option value="personal">Personal</option>
          {owner && <option value="journal">Work</option>}
          {owner && <option value="content">Content</option>}
          {rows?.filter((row) => row.id !== journal.id).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select>
      </label>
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
