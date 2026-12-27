"use client";

import { useState } from "react";
import { archiveTabsTogether } from "@/lib/archiveTabsTogether";
import { setTabArchived, useArchivedTabs } from "@/lib/archivedTabs";
import { readSavedLayout, type SavedLayout } from "@/lib/readSavedLayout";
import { tabLabel, type TabKey } from "@/lib/tabs";
import type { TrackerGroup } from "@/lib/trackerGroup";
import { unarchiveGroupChoices } from "@/lib/unarchiveGroupChoices";
import { tabGroup } from "@/lib/tabGroup";
import { unarchiveTo } from "@/lib/unarchiveTo";
import { showToast } from "@/lib/undo";
import { Sheet } from "./FormSheet";
import { IconArchive } from "./Icons";
import { UnarchiveGroupSheet } from "./UnarchiveGroupSheet";
import { useInGroup } from "@/lib/useInGroup";

/**
 * Header button: archive this tab (confirmed first). Hidden while it's archived. `also` (Preparation's
 * tools that are on) goes with it in one save, so restoring the tab can bring exactly those back.
 */
export function ArchiveButton({ tab, parentLoadsTabs = false, also = [] }: { tab: TabKey; parentLoadsTabs?: boolean; also?: readonly TabKey[] }) {
  const { archived } = useArchivedTabs(!parentLoadsTabs);
  const inGroup = useInGroup();
  const [asking, setAsking] = useState(false);
  if (!archived || archived.has(tab)) return null;
  const label = tabLabel(tab);

  return (
    <>
      <button type="button" className={inGroup ? "btn" : "icon-btn"} aria-label={`Hide ${label}`} onClick={() => setAsking(true)}>
        <IconArchive />{inGroup && " Hide"}
      </button>
      {asking && (
        <Sheet portal={inGroup} title={`Hide ${label}?`} onClose={() => setAsking(false)}>
          <p className="muted" style={{ fontSize: "var(--t-sm)", margin: 0 }}>
            {also.length > 0 && `Its ${also.map(tabLabel).join(", ")} ${also.length > 1 ? "sections go" : "section goes"} with it. `}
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
                if (!(await (also.length ? archiveTabsTogether([tab, ...also]) : setTabArchived(tab, true)))) showToast({ text: "Failed", tone: "error" });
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
 * Slim bar at the top of an archived tab, with Show tracker. When the user has groups, it first
 * asks where the tracker goes: a group, on its own, or back into the group it was hidden from.
 * `also` comes back with it (the tools hidden with Preparation). Renders nothing otherwise.
 */
export function ArchivedBar({ tab, parentLoadsTabs = false, also = [] }: { tab: TabKey; parentLoadsTabs?: boolean; also?: readonly TabKey[] }) {
  const { archived } = useArchivedTabs(!parentLoadsTabs);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<{ layout: SavedLayout; home?: TrackerGroup; groups: TrackerGroup[] } | null>(null);
  const [failed, setFailed] = useState(false);
  if (!archived?.has(tab)) return null;

  async function show() {
    for (const t of [tab, ...also]) {
      if (!(await setTabArchived(t, false))) return showToast({ text: "Failed", tone: "error" });
    }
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
          const home = layout ? tabGroup(tab, layout.groups) : undefined;
          const groups = layout ? unarchiveGroupChoices(tab, layout.groups) : [];
          if (layout && (home || groups.length)) {
            setFailed(false);
            setAsking({ layout, home, groups });
          } else await show();
          setBusy(false);
        }}
      >
        Show tracker
      </button>
      {asking && (
        <UnarchiveGroupSheet
          label={tabLabel(tab)}
          home={asking.home}
          groups={asking.groups}
          busy={busy}
          failed={failed}
          onPick={async (to) => {
            setBusy(true);
            if (to === "stay") {
              setAsking(null);
              await show();
            } else if (await unarchiveTo(tab, to, asking.layout, also)) setAsking(null);
            else setFailed(true);
            setBusy(false);
          }}
          onClose={() => !busy && setAsking(null)}
        />
      )}
    </div>
  );
}
