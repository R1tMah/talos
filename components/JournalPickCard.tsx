import { useState } from "react";
import type { ChatCard } from "@/lib/agent/cards";
import { IconQuestion } from "./Icons";

/**
 * "Which journal?": a journal entry whose message named no journal this account has. Nothing is
 * saved until Save; Cancel puts the words back in the message box when it's empty. Read-only
 * without the handlers (Chat history).
 */
export function JournalPickCard({ card, onSave, onCancel, busy }: {
  card: Extract<ChatCard, { kind: "journal_pick" }>;
  onSave?: (key: string) => void;
  onCancel?: () => void;
  busy?: boolean;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const open = !card.resolved && onSave && onCancel;
  return (
    <div className={`rc${card.resolved ? " resolved" : ""}`}>
      <div className="rc-line">
        <span className="rc-icon">
          <IconQuestion />
        </span>
        <span className="rc-title">Which journal should this go in?</span>
      </div>
      {card.resolved ? (
        <span className="faint" style={{ fontSize: "var(--t-sm)" }}>
          {card.resolved === "saved" ? "Saved" : "Cancelled. Nothing was saved."}
        </span>
      ) : (
        open && (
          <>
            <div className="rc-tabs" role="radiogroup" aria-label="Journal">
              {card.options.map((o) => (
                <button
                  key={o.key}
                  type="button"
                  role="radio"
                  aria-checked={picked === o.key}
                  aria-pressed={picked === o.key}
                  className="tab-chip"
                  onClick={() => setPicked(o.key)}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <div className="rc-actions">
              <button type="button" className="btn btn-primary" disabled={!picked || busy} onClick={() => picked && onSave(picked)}>
                Save
              </button>
              <button type="button" className="btn" disabled={busy} onClick={onCancel}>
                Cancel
              </button>
            </div>
          </>
        )
      )}
    </div>
  );
}
