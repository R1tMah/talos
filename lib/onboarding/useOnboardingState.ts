"use client";

import { useCallback, useEffect, useState } from "react";
import { onboardingStore } from "./onboardingStore";
import type { OnboardingState } from "./types";

// One read per page load, shared by the gate and the onboarding screens; refresh() rereads it
// for everyone after a write.
let current: Promise<OnboardingState> | null = null;
const listeners = new Set<(s: OnboardingState) => void>();

/** This user's onboarding state (null until read), and refresh() to reread it after a change. */
export function useOnboardingState(enabled = true) {
  const [state, setState] = useState<OnboardingState | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const set = (s: OnboardingState) => live && setState(s);
    listeners.add(set);
    (current ??= onboardingStore.getState()).then(set, () => {});
    return () => {
      live = false;
      listeners.delete(set);
    };
  }, [enabled]);

  const refresh = useCallback(async () => {
    current = onboardingStore.getState();
    const s = await current;
    listeners.forEach((l) => l(s));
    return s;
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [enabled, refresh]);

  return { state, refresh };
}
