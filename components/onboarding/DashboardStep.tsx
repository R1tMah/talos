"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { LoadFailed } from "@/components/LoadFailed";
import type { DashboardDraft } from "@/lib/dashboardDraft";
import { pickDraftTrackers } from "@/lib/pickDraftTrackers";
import { initialArrangement } from "@/lib/onboarding/initialArrangement";
import { startingPicks } from "@/lib/onboarding/startingPicks";
import { tabsOn } from "@/lib/onboarding/tabsOn";
import { useOnboardingActions } from "@/lib/onboarding/useOnboardingActions";
import { tabLabel } from "@/lib/tabs";
import { useDashboardCards } from "@/lib/useDashboardCards";
import { visibleTabSections } from "@/lib/visibleTabSections";
import { OnboardingSeason } from "./OnboardingSeason";
import { TrackerPicker } from "./TrackerPicker";

/**
 * "Choose what to track" and "Your dashboard" on one screen: the tracker switches above Home's own
 * editor (DashboardLayout, hosted), both on one draft. A switch shows or hides its card (or its
 * place in a group) at once, and nothing is saved until Continue, which is the editor's Done: picks,
 * order, groups and stat picks in one save. The draft opens on the picks for this user
 * (startingPicks: last visit's, else the intents'), and a first visit also on a layout arranged for
 * how many that is (initialArrangement), so Continue with nothing touched saves only those.
 * `saved` and `intents` come from the onboarding state; `onDirty` tells the flow whether Back would
 * lose changes made here.
 */
export function DashboardStep({ saved, intents, onDone, onDirty }: {
  saved: string[];
  intents: string[];
  onDone: () => void;
  onDirty: (dirty: boolean) => void;
}) {
  const { preview, store, saveDashboard } = useOnboardingActions();
  const { dash, layout, cards, owner, archivedFailed, reloadArchived } = useDashboardCards();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState("");
  const draft = dash.draft;

  const among = useMemo(() => visibleTabSections(owner).flatMap((s) => s.keys as string[]), [owner]);
  const { canHave } = layout.seed;
  const { customJournalIds } = layout;
  // A return keeps the layout it saved; only a first visit is arranged for how many trackers it opens with.
  const start = useCallback((s: DashboardDraft) => {
    const picked = pickDraftTrackers(s, startingPicks(saved, intents), among);
    return saved.length ? picked : initialArrangement(picked, among, canHave, customJournalIds);
  }, [saved, intents, among, canHave, customJournalIds]);
  const hosted = useMemo(() => ({ start }), [start]);

  useEffect(() => {
    onDirty(dash.dirty);
  }, [dash.dirty, onDirty]);
  useEffect(() => () => onDirty(false), [onDirty]);

  const next = async () => {
    if (!draft) return;
    setBusy(true);
    if (!(await saveDashboard(dash))) return setBusy(false);
    // Remembered for the first-log examples and a return here; not worth stopping for.
    const tabs = tabsOn(draft.archived);
    await store.setTabs(tabs).catch(() => {});
    await store.logEvent("tabs_set", { tabs }).catch(() => {});
    onDone();
  };

  return (
    <>
      <section className="card ob-card">
        <h2>Choose what to track</h2>
        <p className="ob-note">Each one you turn on adds its card to your dashboard below. You can change these any time in Settings &gt; Trackers.</p>
        {draft ? (
          <TrackerPicker
            isOn={(key) => !draft.archived.includes(key)}
            onToggle={(key, on) => {
              dash.pickTrackers(on ? [] : [key], [key]);
              setSaid(`${tabLabel(key)} ${on ? "hidden" : "added"}`);
            }}
            disabled={busy || dash.saving}
          />
        ) : archivedFailed ? (
          <LoadFailed onRetry={reloadArchived} />
        ) : (
          <div role="status">Loading trackers…</div>
        )}
        <p className="ob-note" role="status" aria-live="polite">{said}</p>
      </section>
      <section className="card ob-card">
        <h2>Your dashboard</h2>
        <p className="ob-note">
          This is your Home. Drag a card by ⠿ to move it, or open its ⋯ menu to group it, choose its stats, or move it to Once in a while. Edit dashboard on Home changes it later.
        </p>
      </section>
      <OnboardingSeason cards={cards} />
      <DashboardLayout {...layout} seed={{ ...layout.seed, off: preview }} renderHidden={() => null} hosted={hosted} />
      <div className="ob-continue-bar">
        <button type="button" className="btn btn-primary btn-block" onClick={next} disabled={!draft || busy || dash.saving}>
          {busy || dash.saving ? "Saving…" : "Continue"}
        </button>
      </div>
    </>
  );
}
