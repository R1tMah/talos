"use client";

import { useState, type FormEvent } from "react";
import { Segmented } from "@/components/ui";
import { betaCandidatesApi } from "@/lib/betaCandidatesData";
import { logicalToday } from "@/lib/date";
import styles from "./BetaCandidates.module.css";

/** The fast path for "Bruce said X today": a note, feedback or update, and its day (today unless changed). */
export function BetaEntryComposer({ candidateId, name }: { candidateId: string; name: string }) {
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<"feedback" | "update">("feedback");
  const [date, setDate] = useState(() => logicalToday());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const text = body.trim();
    if (!text || busy) return;
    if (text.length > 4000) return setError("Keep it to 4,000 characters.");
    setBusy(true);
    setError(null);
    const res = await betaCandidatesApi.addEntry(candidateId, kind, text, date || logicalToday());
    setBusy(false);
    if (res.status !== "saved") return setError(res.status === "failed" ? "Couldn't save it." : res.detail);
    setBody("");
    setDate(logicalToday());
  };

  return (
    <form className={`card pad ${styles.composer}`} onSubmit={save}>
      <textarea
        className="input"
        rows={3}
        aria-label={`What ${name} said or did`}
        placeholder={kind === "feedback" ? `What did ${name} say?` : `What's new with ${name}?`}
        value={body}
        onChange={(e) => setBody(e.target.value)}
      />
      <div className={styles.composerRow}>
        <Segmented value={kind} onChange={setKind} options={[{ value: "feedback", label: "Feedback" }, { value: "update", label: "Update" }]} />
        <input className="input num" type="date" aria-label="Day" value={date} max={logicalToday()} onChange={(e) => setDate(e.target.value)} />
        <button type="submit" className="btn btn-primary" disabled={busy || !body.trim()}>{busy ? "Saving…" : "Save"}</button>
      </div>
      {error && <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>{error}</p>}
    </form>
  );
}
