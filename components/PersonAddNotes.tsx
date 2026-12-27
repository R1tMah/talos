/**
 * For someone People knows only by invite or account: notes, feedback and a timeline need a
 * candidate record, so this offers to make one, linked by their email.
 */
export function PersonAddNotes({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="card pad">
      <p className="muted" style={{ margin: "0 0 var(--s-3)", fontSize: "var(--t-sm)" }}>
        No notes yet. Add notes to keep why they&rsquo;d be good, their feedback and a timeline.
      </p>
      <button type="button" className="btn btn-block" onClick={onAdd}>
        Add notes
      </button>
    </div>
  );
}
