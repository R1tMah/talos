"use client";

import "@/app/onboarding/onboarding.css";
import { useEffect, useState } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader } from "@/components/ui";
import { useAiOff } from "@/lib/ai/useAiOff";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { checklistItems } from "@/lib/onboarding/checklistItems";
import { deviceKind } from "@/lib/onboarding/deviceKind";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import type { ChecklistItem, DeviceKind } from "@/lib/onboarding/types";
import { useChecklistFacts } from "@/lib/onboarding/useChecklistFacts";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";
import { ChecklistRows } from "./ChecklistRows";

/**
 * Settings > Setup checklist: the steps that need a phone and those that need a computer,
 * this device's first. Never lost: it's here whether or not the home card was dismissed.
 * The other device's Home Screen and notifications show ticked once that device has seen them.
 */
export function SetupChecklist() {
  const { state, refresh } = useOnboardingState();
  const { archived } = useArchivedTabs();
  const aiOff = useAiOff() === true;
  const [kind, setKind] = useState<DeviceKind | null>(null);
  useEffect(() => setKind(deviceKind(navigator)), []);
  const facts = useChecklistFacts(kind, state?.checklistDone, true, refresh);

  if (!state || !kind) return <PageSkeleton />;
  const applicationsOn = archived !== null && !archived.has("applications");
  const other: DeviceKind = kind === "phone" ? "computer" : "phone";
  const tick = (item: ChecklistItem) => onboardingStore.tickChecklist([item]).then(refresh, () => {});
  const title = (k: DeviceKind) => (k === "phone" ? "On your phone" : "On a computer");

  return (
    <main className="screen">
      <ScreenHeader title="Setup checklist" back="/settings/app" />
      {[kind, other].map((k) => (
        <div key={k}>
          <span className="label group-title">
            {title(k)}
            {k === kind ? " (this device)" : ""}
          </span>
          <section className="card ob-card">
            <ChecklistRows items={checklistItems(k, applicationsOn, aiOff)} facts={facts} onTick={tick} links={k === kind} />
          </section>
        </div>
      ))}
      {state.checklistDismissed && (
        <button type="button" className="ob-link" onClick={() => onboardingStore.dismissChecklist(false).then(refresh, () => {})}>
          Show setup suggestions again
        </button>
      )}
    </main>
  );
}
