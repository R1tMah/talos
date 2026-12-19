"use client";

import { useState } from "react";
import { setTabArchived, useArchivedTabs } from "@/lib/archivedTabs";
import { tabLabel, type TabKey } from "@/lib/tabs";
import { showToast } from "@/lib/undo";
import { Sheet } from "./FormSheet";
import { IconArchive } from "./Icons";
import { useInGroup } from "@/lib/useInGroup";

/** Header button: archive this tab (confirmed first). Hidden while it's archived. */
export function ArchiveButton({ tab, parentLoadsTabs = false }: { tab: TabKey; parentLoadsTabs?: boolean }) {
  const { archived } = useArchivedTabs(!parentLoadsTabs);
  const inGroup = useInGroup();
  const [asking, setAsking] = useState(false);
  if (!archived || archived.has(tab)) return null;
  const label = tabLabel(tab);

  return (
    <>
      <button type="button" className={inGroup ? "btn" : "icon-btn"} aria-label={`${inGroup ? "Archive" : "Hide"} ${label}`} onClick={() => setAsking(true)}>
        <IconArchive />{inGroup && " Archive"}
      </button>
      {asking && (
        <Sheet portal={inGroup} title={`Hide ${label}?`} onClose={() => setAsking(false)}>
          <p className="muted" style={{ fontSize: "var(--t-sm)", margin: 0 }}>
            It moves to Hidden trackers on Home and Chat won&rsquo;t log to it. Your data stays.
          </p>
          <div className="sheet-actions">
            <button type="button" className="btn" onClick={() => setAsking(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={async () => {
                setAsking(false);
                if (!(await setTabArchived(tab, true))) showToast({ text: "Failed", tone: "error" });
              }}
            >
              Hide
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}

/** Slim bar at the top of an archived tab, with Unarchive. Renders nothing otherwise. */
export function ArchivedBar({ tab, parentLoadsTabs = false }: { tab: TabKey; parentLoadsTabs?: boolean }) {
  const { archived } = useArchivedTabs(!parentLoadsTabs);
  if (!archived?.has(tab)) return null;
  return (
    <div className="card archived-bar" role="status">
      <span className="muted">Hidden</span>
      <button
        type="button"
        className="btn btn-sm"
        onClick={async () => {
          if (!(await setTabArchived(tab, false))) showToast({ text: "Failed", tone: "error" });
        }}
      >
        Show tracker
      </button>
    </div>
  );
}
