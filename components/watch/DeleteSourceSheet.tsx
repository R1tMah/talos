import { Sheet } from "@/components/FormSheet";
import { deleteWording } from "@/lib/watch/deleteWording";
import type { WatchKind } from "@/lib/watch/types";

/** "Delete Jobs for good?" with Cancel, Hide instead (while it's shown) and Delete, as DeletePlaceSheet asks for a place. */
export function DeleteSourceSheet({ source, busy, onCancel, onHide, onDelete }: {
  source: { kind: WatchKind; title: string; enabled: boolean };
  busy: boolean;
  onCancel: () => void;
  onHide?: () => void;
  onDelete: () => void;
}) {
  const w = deleteWording(source);
  return (
    <Sheet title={w.title} onClose={onCancel}>
      <div className="cal-form">
        <p className="muted" style={{ margin: 0 }}>{w.body}</p>
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          {w.hideInstead && onHide && (
            <button type="button" className="btn" disabled={busy} onClick={onHide}>
              Hide instead
            </button>
          )}
          <button type="button" className="btn btn-primary" style={{ background: "var(--danger)" }} disabled={busy} onClick={onDelete}>
            Delete
          </button>
        </div>
      </div>
    </Sheet>
  );
}
