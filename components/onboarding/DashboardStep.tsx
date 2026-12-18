"use client";

import { useState } from "react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { useDashboardCards } from "@/lib/useDashboardCards";
import { tabsOn } from "@/lib/onboarding/tabsOn";
import { useOnboardingActions } from "@/lib/onboarding/useOnboardingActions";
import { OnboardingSeason } from "./OnboardingSeason";

/**
 * "Your dashboard": Home's own editor (DashboardLayout, editOnly) on the trackers just picked, with
 * their real numbers, empty for a new account just as Home shows them. Continue is the editor's
 * Done; with nothing changed it saves nothing, leaving the Home they'd have had anyway. Back drops
 * the draft: the tab picker it returns to changes which trackers there are.
 */
export function DashboardStep({ onDone }: { onDone: () => void }) {
  const { preview, store, saveDashboard } = useOnboardingActions();
  const { dash, layout, cards } = useDashboardCards();
  const [busy, setBusy] = useState(false);

  const next = async () => {
    setBusy(true);
    const draft = dash.draft;
    // No draft means the editor never opened (a read failed): there's nothing to save.
    if (draft && !(await saveDashboard(dash))) return setBusy(false);
    if (draft) await store.setTabs(tabsOn(draft.archived)).catch(() => {});
    onDone();
  };

  return (
    <>
      <section className="card ob-card">
        <h2>Your dashboard</h2>
        <p className="ob-note">
          This is your Home. Drag a card by ⠿ to move it, or open its ⋯ menu to group it, choose its stats, or move it to Once in a while. Edit dashboard on Home changes it later.
        </p>
      </section>
      {/* The season atop it, as on Home (2G-05). */}
      <OnboardingSeason cards={cards} />
      <DashboardLayout {...layout} seed={{ ...layout.seed, off: preview }} editOnly />
      <div className="ob-continue-bar">
        <button type="button" className="btn btn-primary btn-block" onClick={next} disabled={busy || dash.saving}>
          {busy || dash.saving ? "Saving…" : "Continue"}
        </button>
      </div>
    </>
  );
}
