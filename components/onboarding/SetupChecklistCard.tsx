"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { IconX } from "@/components/Icons";
import { useAiOff } from "@/lib/ai/useAiOff";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { checklistDone } from "@/lib/onboarding/checklistDone";
import { checklistItems } from "@/lib/onboarding/checklistItems";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import type { ChecklistItem, DeviceKind, OnboardingState } from "@/lib/onboarding/types";
import { useChecklistFacts } from "@/lib/onboarding/useChecklistFacts";
import { ChecklistRows } from "./ChecklistRows";

/**
 * On the home screen of the device that didn't run onboarding: the steps that need this one.
 * Put away once everything on it is done, or with ×; Settings > Setup checklist keeps it.
 */
export function SetupChecklistCard({ state, kind, onChange }: { state: OnboardingState; kind: DeviceKind; onChange: () => void }) {
  const { archived } = useArchivedTabs();
  const aiOff = useAiOff() === true;
  const facts = useChecklistFacts(kind, state.checklistDone);
  const [closed, setClosed] = useState(false);
  const items = checklistItems(kind, archived !== null && !archived.has("applications"), aiOff);

  const allDone = !!facts && items.every((i) => checklistDone(i, facts));
  // Nothing left: put away for good, which also lets the day-2/3 offer have its turn.
  useEffect(() => {
    if (allDone) onboardingStore.dismissChecklist(true).catch(() => {});
  }, [allDone]);

  if (closed || !facts || allDone) return null;

  const tick = (item: ChecklistItem) => onboardingStore.tickChecklist([item]).then(onChange, () => {});
  const dismiss = () => {
    setClosed(true);
    onboardingStore.dismissChecklist(true).then(onChange, () => {});
  };

  return (
    <section className="card ob-card ob-checklist-card" aria-label="Setup checklist">
      <div className="ob-checklist-head">
        <h2>{kind === "computer" ? "Finish setting up on this computer" : "Finish setting up on this phone"}</h2>
        <button type="button" className="icon-btn" aria-label="Dismiss" onClick={dismiss}>
          <IconX size={16} />
        </button>
      </div>
      <ChecklistRows items={items} facts={facts} onTick={tick} />
      <Link href="/settings/setup" className="ob-link">
        Setup checklist in Settings
      </Link>
    </section>
  );
}
