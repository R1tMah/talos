"use client";

import { useState } from "react";
import { LoadFailed } from "@/components/LoadFailed";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader } from "@/components/ui";
import { setTabArchived, useArchivedTabs } from "@/lib/archivedTabs";
import { careerArchiveChanges } from "@/lib/careerSetup/careerArchiveChanges";
import type { CareerSetup } from "@/lib/careerSetup/CareerSetup";
import { careerSetupFrom } from "@/lib/careerSetup/careerSetupFrom";
import { tabsOn } from "@/lib/onboarding/tabsOn";
import type { TabKey } from "@/lib/tabs";
import { useIsOwner } from "@/lib/useIsOwner";
import { visibleTabSections } from "@/lib/visibleTabSections";
import { CareerSetupChoices } from "./CareerSetupChoices";

/**
 * Settings > Career setup: onboarding's Career setup, opened on what the tracker switches say now.
 * Save only turns Career's trackers on or off, as Settings > Trackers would, one switch at a time:
 * groups, order and Home's cards stay as they are, and a hidden tracker keeps its history.
 */
export function CareerSetupSettings() {
  const { archived, failed, reload } = useArchivedTabs();
  const owner = useIsOwner();
  const [edited, setEdited] = useState<CareerSetup | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);

  if (!archived && failed) {
    return (
      <main className="screen">
        <ScreenHeader title="Career setup" back="/settings" />
        <LoadFailed onRetry={reload} />
      </main>
    );
  }
  if (!archived || owner === null) return <PageSkeleton />;

  const on = tabsOn([...archived]);
  const available = visibleTabSections(owner).flatMap((s) => s.keys as string[]);
  const setup = edited ?? careerSetupFrom(on);
  const changes = careerArchiveChanges(on, setup, available);

  const save = async () => {
    setBusy(true);
    setNotice(null);
    let done = 0;
    for (const c of changes) {
      if (!(await setTabArchived(c.tab as TabKey, c.archive))) break;
      done++;
    }
    setBusy(false);
    if (done < changes.length) return setNotice({ text: "Couldn't save every change. Try again.", ok: false });
    setNotice({ text: "Saved.", ok: true });
  };

  return (
    <main className="screen">
      <ScreenHeader title="Career setup" back="/settings" />
      <section className="card ob-card">
        <p className="ob-note">
          Choose what your job search needs. Saving turns trackers on or off. Your dashboard&rsquo;s groups and order stay as they are, and a tracker you turn off keeps its history.
        </p>
        <CareerSetupChoices
          setup={setup}
          onChange={(next) => {
            setNotice(null);
            setEdited(next);
          }}
          available={available}
          placeCards={false}
          disabled={busy}
        />
        {notice && (
          <p role={notice.ok ? "status" : "alert"} className={notice.ok ? "ob-note" : "ob-error"}>
            {notice.text}
          </p>
        )}
        <button type="button" className="btn btn-primary btn-block" onClick={save} disabled={busy || !changes.length}>
          {busy ? "Saving…" : "Save"}
        </button>
      </section>
    </main>
  );
}
