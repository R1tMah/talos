"use client";

import type { RestoreTarget } from "@/lib/RestoreTarget";
import type { TrackerGroup } from "@/lib/trackerGroup";
import { Sheet } from "./FormSheet";
import { GroupIcon } from "./GroupIcon";

/**
 * Asked as a hidden tracker comes back: into one of these groups, or (when `home` is the group it
 * was hidden from) back there or on its own; with no `home`, on its own.
 */
export function UnarchiveGroupSheet({ label, home, groups, busy = false, failed = false, onPick, onClose }: {
  label: string;
  home?: TrackerGroup;
  groups: readonly TrackerGroup[];
  busy?: boolean;
  failed?: boolean;
  onPick: (to: RestoreTarget) => void;
  onClose: () => void;
}) {
  return (
    <Sheet title={home ? `Where should ${label} go?` : `Add ${label} to a group?`} onClose={onClose} portal>
      {groups.length > 0 && (
        <>
          {home && <span className="label">Move to another group</span>}
          <div className="card list">
            {groups.map((g) => (
              <button key={g.id} type="button" className="row" disabled={busy} onClick={() => onPick({ group: g.id })}>
                <GroupIcon name={g.icon} size={18} />
                <span className="row-label">{g.name}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {failed && <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>Couldn&rsquo;t save. Try again.</p>}
      <div className="sheet-actions">
        {home ? (
          <>
            <button type="button" className="btn" disabled={busy} onClick={() => onPick("main")}>
              On its own
            </button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onPick("stay")}>
              Keep in {home.name}
            </button>
          </>
        ) : (
          <button type="button" className="btn" disabled={busy} onClick={() => onPick("stay")}>
            No group
          </button>
        )}
      </div>
    </Sheet>
  );
}
