"use client";

import { useState } from "react";
import { MESSAGE_MAX } from "@/lib/feedback/feedbackInput";
import { lastPage } from "@/lib/lastPage";
import { Sheet } from "./FormSheet";

/** Send feedback: a message, and the page it's about unless the sender turns that off. */
export function FeedbackSheet({ onClose, onSent }: { onClose: () => void; onSent: () => void }) {
  const [page] = useState(lastPage);
  const [message, setMessage] = useState("");
  const [withPage, setWithPage] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return setError("Write something first.");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, path: withPage ? page : null }),
      });
      if (res.ok) return onSent();
      setError(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Failed. Try again.");
    } catch {
      setError("Failed. Check your connection and try again.");
    }
    setBusy(false);
  };

  return (
    <Sheet title="Send feedback" onClose={onClose}>
      <form onSubmit={send}>
        <div className="form">
          <label className="field full">
            <span className="field-label">
              <span className="label">What's working, what isn't, what you wish it did</span>
            </span>
            <textarea className="input" autoFocus maxLength={MESSAGE_MAX} value={message} onChange={(e) => setMessage(e.target.value)} />
          </label>
          {page && (
            <label className="field full">
              <span className="field-label">
                <span className="label">Include this page</span>
              </span>
              <span className="toggle">
                <span className="muted num">{page}</span>
                <button type="button" role="switch" className="switch" aria-checked={withPage} onClick={() => setWithPage(!withPage)} />
              </span>
            </label>
          )}
        </div>
        {error && (
          <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: "var(--s-3) 0 0" }}>
            {error}
          </p>
        )}
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Sending…" : "Send"}
          </button>
        </div>
      </form>
    </Sheet>
  );
}
