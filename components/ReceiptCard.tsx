import Link from "next/link";
import type { ReceiptView } from "@/lib/chat/ReceiptView";
import { fmtDay } from "@/lib/date";
import { IconCheck } from "./Icons";

/**
 * A saved write as a record: what was saved, its value, the date, then View entry and Undo.
 * Built from the confirmed server receipt only. No avatar, no "TALOS", no prose. Read-only
 * (Chat history) without `onUndo`.
 */
export function ReceiptCard({ view, href, onUndo, anchorId }: { view: ReceiptView; href?: string | null; onUndo?: () => void; anchorId?: string }) {
  const undone = view.state === "undone";
  const undo = view.canUndo && onUndo;
  return (
    <div className={`receipt${undone ? " undone" : ""}`} data-msg-id={anchorId} tabIndex={anchorId ? -1 : undefined}>
      <div className="receipt-head">
        <span className="receipt-icon" aria-hidden>
          <IconCheck size={14} />
        </span>
        <span className="receipt-title">{view.title}</span>
        {view.estimate && <span className="tag tag-outline">Estimate</span>}
        {view.date && <span className={`receipt-date num${undone ? " rc-strike" : ""}`}>{fmtDay(view.date)}</span>}
      </div>
      {view.value && <span className={`receipt-value num${undone ? " rc-strike" : ""}`}>{view.value}</span>}
      {(view.detail || undone || href || undo) && (
        <div className="receipt-foot">
          {view.detail && <span className={`receipt-detail num${undone ? " rc-strike" : ""}`}>{view.detail}</span>}
          {undone ? (
            <span className="receipt-done">Undone</span>
          ) : (
            (href || undo) && (
              <span className="receipt-actions">
                {href && (
                  <Link href={href} className="btn btn-sm btn-ghost">
                    View entry
                  </Link>
                )}
                {undo && (
                  <button type="button" className="btn btn-sm btn-ghost" onClick={onUndo}>
                    Undo
                  </button>
                )}
              </span>
            )
          )}
        </div>
      )}
    </div>
  );
}
