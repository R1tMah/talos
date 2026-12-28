import { useState } from "react";
import type { ChatCard } from "@/lib/agent/cards";
import { IconQuestion } from "./Icons";
import { SaveError } from "./SaveError";

/**
 * "Which journal?": a journal entry whose message named no journal this account has. Nothing is
 * saved until Save; Cancel puts the words back in the message box when it's empty. Read-only
 * without the handlers (Chat history). Once answered, ResultCard shows it collapsed instead.
 */
export function JournalPickCard({ card, onSave, onCancel, saving = false, error }: {
  card: Extract<ChatCard, { kind: "journal_pick" }>;
  onSave?: (key: string) => void;
  onCancel?: () => void;
  /** Save was tapped and the server hasn't answered: nothing is shown as saved yet. */
  saving?: boolean;
  error?: string;
}) {
  // A reload mid-save keeps the pick it's saving.
  const [picked, setPicked] = useState<string | null>(card.saving && "journal" in card.saving ? card.saving.journal : null);
  const open = !card.resolved && onSave && onCancel;
  return (
    <div className="rc" aria-busy={saving || undefined}>
      <div className="rc-line">
        <span className="rc-icon">
          <IconQuestion />
        </span>
        <span className="rc-title">Which journal should this go in?</span>
      </div>
      <SaveError text={error} />
      {open && (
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
                disabled={saving}
                onClick={() => setPicked(o.key)}
              >
                {o.label}
              </button>
            ))}
          </div>
          <div className="rc-actions">
            <button type="button" className="btn btn-primary" disabled={!picked || saving} onClick={() => picked && onSave(picked)}>
              {saving ? "Saving…" : "Save"}
            </button>
            <button type="button" className="btn" disabled={saving} onClick={onCancel}>
              Cancel
            </button>
          </div>
        </>
      )}
    </div>
  );
}
