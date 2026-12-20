"use client";

import "@/app/onboarding/onboarding.css";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader } from "@/components/ui";
import { checklistItems } from "@/lib/onboarding/checklistItems";
import { deviceKind } from "@/lib/onboarding/deviceKind";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import type { DeviceKind } from "@/lib/onboarding/types";
import { useChecklistFacts } from "@/lib/onboarding/useChecklistFacts";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";
import { ChecklistRows } from "./ChecklistRows";

/**
 * Settings > Setup checklist: the steps that need a phone, ticked once the phone has seen them.
 * Never lost: it's here whether or not the home card was dismissed. The optional extras (Claude
 * or Gemini, the Chrome add-on) aren't steps: they're in Settings > Integrations.
 */
export function SetupChecklist() {
  const { state, refresh } = useOnboardingState();
  const [kind, setKind] = useState<DeviceKind | null>(null);
  useEffect(() => setKind(deviceKind(navigator)), []);
  const facts = useChecklistFacts(kind, state?.checklistDone, true, refresh);

  if (!state || !kind) return <PageSkeleton />;

  return (
    <main className="screen">
      <ScreenHeader title="Setup checklist" back="/settings/app" />
      <span className="label group-title">On your phone{kind === "phone" ? " (this device)" : ""}</span>
      <section className="card ob-card">
        <ChecklistRows items={checklistItems("phone")} facts={facts} links={kind === "phone"} />
      </section>
      <p className="ob-note">
        To log from Claude or Gemini, or save jobs from Chrome, see <Link href="/settings/integrations" className="ob-link">Settings › Integrations</Link>.
      </p>
      {state.checklistDismissed && (
        <button type="button" className="ob-link" onClick={() => onboardingStore.dismissChecklist(false).then(refresh, () => {})}>
          Show setup suggestions again
        </button>
      )}
    </main>
  );
}
