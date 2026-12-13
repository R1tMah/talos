"use client";

import { useCallback, useEffect, useState } from "react";
import { useAiOff } from "@/lib/ai/useAiOff";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { FLAGS } from "@/lib/flags";
import { desktopSetupItems } from "./desktopSetupItems";
import { deviceKind } from "./deviceKind";
import { onboardingStore } from "./onboardingStore";
import type { DeviceKind } from "./types";
import { useChecklistFacts } from "./useChecklistFacts";
import { useOnboardingState } from "./useOnboardingState";

/**
 * Desktop-only setup suggestion state shared by the Settings card and the Settings tab dot.
 * Never activates on mobile or before onboarding, AI, archived-tab, and checklist-fact state
 * have all resolved.
 */
export function useDesktopSetup(enabled = true) {
  const activeFlag = enabled && FLAGS.onboarding;
  const [kind, setKind] = useState<DeviceKind | null>(null);
  useEffect(() => {
    if (activeFlag) setKind(deviceKind(navigator));
  }, [activeFlag]);

  const onComputer = activeFlag && kind === "computer";
  const { state, refresh } = useOnboardingState(onComputer);
  const ready = onComputer && state?.step === "done" && !state.checklistDismissed;
  const aiOff = useAiOff();
  const { archived } = useArchivedTabs(ready);
  const facts = useChecklistFacts(kind, state?.checklistDone, ready, refresh);

  const items = desktopSetupItems({
    kind,
    state,
    aiOff,
    applicationsArchived: ready && archived ? archived.has("applications") : null,
    facts,
  });

  const dismiss = useCallback(async () => {
    await onboardingStore.dismissChecklist(true);
    await refresh();
  }, [refresh]);

  return { items, active: items.length > 0, dismiss };
}
