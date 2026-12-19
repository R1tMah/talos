"use client";

import { useState } from "react";
import { setTabArchived, useArchivedTabs } from "@/lib/archivedTabs";
import { readSavedLayout, type SavedLayout } from "@/lib/readSavedLayout";
import { tabLabel, type TabKey } from "@/lib/tabs";
import type { TrackerGroup } from "@/lib/trackerGroup";
import { unarchiveGroupChoices } from "@/lib/unarchiveGroupChoices";
import { unarchiveIntoGroup } from "@/lib/unarchiveIntoGroup";
import { showToast } from "@/lib/undo";
import { Sheet } from "./FormSheet";
import { IconArchive } from "./Icons";
import { UnarchiveGroupSheet } from "./UnarchiveGroupSheet";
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

/**
 * Slim bar at the top of an archived tab, with Show tracker. When the user has groups and none
 * holds this tracker, it first asks which group to put it in. Renders nothing otherwise.
 */
export function ArchivedBar({ tab, parentLoadsTabs = false }: { tab: TabKey; parentLoadsTabs?: boolean }) {
  const { archived } = useArchivedTabs(!parentLoadsTabs);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<{ layout: SavedLayout; groups: TrackerGroup[] } | null>(null);
  const [failed, setFailed] = useState(false);
  if (!archived?.has(tab)) return null;

  async function show() {
    if (!(await setTabArchived(tab, false))) showToast({ text: "Failed", tone: "error" });
  }

  return (
    <div className="card archived-bar" role="status">
      <span className="muted">Hidden</span>
      <button
        type="button"
        className="btn btn-sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          // A layout that can't be read just skips the question: showing the tracker matters more.
          const layout = await readSavedLayout();
          const groups = layout ? unarchiveGroupChoices(tab, layout.groups) : [];
          if (layout && groups.length) {
            setFailed(false);
            setAsking({ layout, groups });
          } else await show();
          setBusy(false);
        }}
      >
        Show tracker
      </button>
      {asking && (
        <UnarchiveGroupSheet
          label={tabLabel(tab)}
          groups={asking.groups}
          busy={busy}
          failed={failed}
          onPick={async (groupId) => {
            setBusy(true);
            if (!groupId) {
              setAsking(null);
              await show();
            } else if (await unarchiveIntoGroup(tab, groupId, asking.layout)) setAsking(null);
            else setFailed(true);
            setBusy(false);
          }}
          onClose={() => !busy && setAsking(null)}
        />
      )}
    </div>
  );
}
