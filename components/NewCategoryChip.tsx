"use client";

import { useId, useRef, useState } from "react";
import { validateJournalName, type CustomJournal } from "@/lib/journals";
import { journalsApi } from "@/lib/journalsData";
import { useJoinJournalsGroup } from "@/lib/useJoinJournalsGroup";
import styles from "./NewCategoryChip.module.css";

/**
 * The last chip in a row of categories: "+ New" turns into a name field in place. Enter creates the
 * category (its Home card joins the journals group), Escape or leaving it empty puts the chip back.
 */
export function NewCategoryChip({ existing, disabled, onCreated }: {
  existing: readonly CustomJournal[] | null;
  disabled?: boolean;
  onCreated: (saved: CustomJournal) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const chip = useRef<HTMLButtonElement>(null);
  const errorId = useId();
  const joinGroup = useJoinJournalsGroup();

  function cancel(refocus: boolean) {
    setEditing(false);
    setName("");
    setError(null);
    if (refocus) requestAnimationFrame(() => chip.current?.focus());
  }

  async function submit() {
    if (busy) return;
    const check = validateJournalName(name, existing ?? []);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setBusy(true);
    setError(null);
    const res = await journalsApi.add(check.name);
    if (res.status === "saved" || res.status === "unchanged") {
      await joinGroup(res.row.id).catch(() => false);
      setBusy(false);
      setEditing(false);
      setName("");
      onCreated(res.row);
      return;
    }
    setBusy(false);
    setError(res.status === "conflict" || res.status === "reserved" || res.status === "invalid" ? res.detail : "Couldn’t create the category.");
  }

  if (!editing) {
    return (
      <button ref={chip} type="button" className={`tab-chip ${styles.add}`} disabled={disabled} onClick={() => setEditing(true)}>
        + New
      </button>
    );
  }
  return (
    <span className={styles.field}>
      <input
        autoFocus
        className={`tab-chip ${styles.input}`}
        aria-label="New category name"
        aria-describedby={error ? errorId : undefined}
        aria-invalid={error ? true : undefined}
        maxLength={40}
        placeholder="Name"
        value={name}
        disabled={busy}
        onChange={(event) => {
          setName(event.target.value);
          setError(null);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void submit();
          } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            cancel(true);
          }
        }}
        onBlur={() => {
          if (!name.trim() && !busy) cancel(false);
        }}
      />
      {error && <span id={errorId} role="alert" className={styles.error}>{error}</span>}
    </span>
  );
}
