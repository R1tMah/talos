"use client";

import type { TrackerGroup } from "@/lib/trackerGroup";
import { Sheet } from "./FormSheet";
import { GroupIcon } from "./GroupIcon";

/** Asked as a hidden tracker comes back: put it in one of these groups, or keep it on its own. */
export function UnarchiveGroupSheet({ label, groups, busy = false, failed = false, onPick, onClose }: {
  label: string;
  groups: readonly TrackerGroup[];
  busy?: boolean;
  failed?: boolean;
  /** null: no group. */
  onPick: (groupId: string | null) => void;
  onClose: () => void;
}) {
  return (
    <Sheet title={`Add ${label} to a group?`} onClose={onClose} portal>
      <div className="card list">
        {groups.map((g) => (
          <button key={g.id} type="button" className="row" disabled={busy} onClick={() => onPick(g.id)}>
            <GroupIcon name={g.icon} size={18} />
            <span className="row-label">{g.name}</span>
          </button>
        ))}
      </div>
      {failed && <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>Couldn&rsquo;t save. Try again.</p>}
      <div className="sheet-actions">
        <button type="button" className="btn" disabled={busy} onClick={() => onPick(null)}>
          No group
        </button>
      </div>
    </Sheet>
  );
}
