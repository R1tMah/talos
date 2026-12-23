"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { validateJournalName, type CustomJournal } from "@/lib/journals";
import { journalsApi } from "@/lib/journalsData";

/** Sheet to create a new custom journal or rename an existing one, with collision checks. */
export function JournalNameSheet({
  existing,
  journal,
  onDone,
  onClose,
}: {
  existing: readonly CustomJournal[];
  journal?: CustomJournal;
  onDone: (saved: CustomJournal) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(journal?.name ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    const check = validateJournalName(name, existing, journal?.id);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    if (journal && check.name === journal.name) {
      onClose();
      return;
    }
    setBusy(true);
    setError(null);
    const res = journal ? await journalsApi.rename(journal.id, check.name) : await journalsApi.add(check.name);
    setBusy(false);
    if (res.status === "saved" || res.status === "unchanged") {
      onDone(res.row);
      return;
    }
    if (res.status === "conflict" || res.status === "reserved" || res.status === "invalid") {
      setError(res.detail);
      return;
    }
    setError(res.status === "not_found" ? "That journal was deleted." : "Failed.");
  };

  return (
    <Sheet title={journal ? "Rename category" : "New category"} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="field">
          <label className="label" htmlFor="journal-name-input">
            Name
          </label>
          <input
            id="journal-name-input"
            className="input"
            autoFocus
            maxLength={40}
            placeholder="Gratitude, Dreams, Book notes…"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError(null);
            }}
          />
          {!journal && (
            <span className="faint" style={{ fontSize: "var(--t-xs)" }}>
              Works right away in chat (e.g. &ldquo;{(name.trim() || "gratitude").toLowerCase()}: …&rdquo;) and in Claude.
            </span>
          )}
        </div>
        {error && (
          <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: "var(--s-2) 0 0" }}>
            {error}
          </p>
        )}
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {journal ? "Save" : "Create"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
