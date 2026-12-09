import { Sheet } from "@/components/FormSheet";

/** "Delete Paris?" with Cancel / Delete, as DeleteSourceSheet asks before deleting a source. */
export function DeletePlaceSheet({ place, nextDefault, busy, onCancel, onDelete }: {
  place: string;
  /** Deleting the default: the place that becomes the default instead. */
  nextDefault: string | null;
  busy: boolean;
  onCancel: () => void;
  onDelete: () => void;
}) {
  return (
    <Sheet title={`Delete ${place}?`} onClose={onCancel}>
      <div className="cal-form">
        <p className="muted" style={{ margin: 0 }}>
          {nextDefault
            ? `${place} is the default. ${nextDefault} becomes the default instead.`
            : `${place} comes off this card. You can add it again by searching.`}
        </p>
        <div className="sheet-actions">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" style={{ background: "var(--danger)" }} disabled={busy} onClick={onDelete}>
            Delete
          </button>
        </div>
      </div>
    </Sheet>
  );
}
