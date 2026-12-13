"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { LoadFailed } from "@/components/LoadFailed";
import { ScreenHeader } from "@/components/ui";
import { setTabArchived, useArchivedTabs } from "@/lib/archivedTabs";
import { tabLabel, type TabKey } from "@/lib/tabs";
import { TabSections } from "@/components/TabSections";

/** Settings > Tabs: show or archive each tab, grouped in accordions. Archiving asks first. */
export default function TabsSettingsPage() {
  const { archived, failed, reload } = useArchivedTabs();
  const [archiving, setArchiving] = useState<{ tab: TabKey; label: string; archive: boolean } | null>(null);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);

  return (
    <main className="screen">
      <ScreenHeader title="Tabs" back="/settings" />
      {notice && (
        <p role="status" style={{ color: notice.ok ? "var(--accent)" : "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
          {notice.text}
        </p>
      )}
      {!archived && failed && <LoadFailed onRetry={reload} />}
      <TabSections
        isOn={(key) => !!archived && !archived.has(key)}
        disabled={!archived}
        value={(on) => (!archived ? "" : on ? "Shown" : "Archived")}
        onToggle={(key, on) => setArchiving({ tab: key, label: tabLabel(key), archive: on })}
      />
      <p className="faint" style={{ fontSize: "var(--t-xs)", margin: "calc(-1 * var(--s-2)) var(--s-4) 0" }}>
        Archived tabs move to the bottom of Tabs and chat won&rsquo;t log to them. Weight, Nutrition and Long Term always stay.
      </p>

      {archiving && (
        <Sheet title={`${archiving.archive ? "Archive" : "Unarchive"} ${archiving.label}?`} onClose={() => setArchiving(null)}>
          <p className="muted" style={{ fontSize: "var(--t-sm)", margin: 0 }}>
            {archiving.archive
              ? "It moves to Archived at the bottom of Tabs and chat won't log to it. Your data stays."
              : "It goes back on Tabs and chat logs to it again."}
          </p>
          <div className="sheet-actions">
            <button type="button" className="btn" onClick={() => setArchiving(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={async () => {
                const a = archiving;
                setArchiving(null);
                const ok = await setTabArchived(a.tab, a.archive);
                setNotice(ok ? { text: `${a.label} ${a.archive ? "archived" : "unarchived"}.`, ok: true } : { text: "Failed", ok: false });
              }}
            >
              {archiving.archive ? "Archive" : "Unarchive"}
            </button>
          </div>
        </Sheet>
      )}
    </main>
  );
}
