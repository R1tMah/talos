"use client";

import { useCallback, useEffect, useState } from "react";
import type { OnboardingState, OnboardingStore } from "./types";
import { useOnboardingActions } from "./useOnboardingActions";

// One read per page load, shared by the gate and the onboarding screens; refresh() rereads it
// for everyone after a write. Kept per store, so the owner's preview (its own in-memory store)
// never shares or replaces the real state.
interface Hub {
  current: Promise<OnboardingState> | null;
  listeners: Set<(s: OnboardingState) => void>;
}
const hubs = new WeakMap<OnboardingStore, Hub>();
const hubOf = (store: OnboardingStore) => {
  let hub = hubs.get(store);
  if (!hub) hubs.set(store, (hub = { current: null, listeners: new Set() }));
  return hub;
};

/**
 * This user's onboarding state (null until read), and refresh() to reread it after a change.
 * refreshWith(apply) also makes the caller's own changes in the same render as the new state.
 * publish(s) hands everyone a state the caller has just saved, without reading it again.
 */
export function useOnboardingState(enabled = true) {
  const { store } = useOnboardingActions();
  const [state, setState] = useState<OnboardingState | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const hub = hubOf(store);
    let live = true;
    const set = (s: OnboardingState) => live && setState(s);
    hub.listeners.add(set);
    (hub.current ??= store.getState()).then(set, () => {});
    return () => {
      live = false;
      hub.listeners.delete(set);
    };
  }, [enabled, store]);

  // `apply` runs in the same tick as the listeners, so React renders the caller's own state
  // changes and the new state together, never one without the other.
  const refreshWith = useCallback(async (apply?: () => void) => {
    const hub = hubOf(store);
    hub.current = store.getState();
    const s = await hub.current;
    apply?.();
    hub.listeners.forEach((l) => l(s));
    return s;
  }, [store]);
  const refresh = useCallback(() => refreshWith(), [refreshWith]);
  // A state this screen has just saved, shown everywhere at once without a reread.
  const publish = useCallback((s: OnboardingState) => {
    const hub = hubOf(store);
    hub.current = Promise.resolve(s);
    hub.listeners.forEach((l) => l(s));
  }, [store]);

  useEffect(() => {
    if (!enabled) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [enabled, refresh]);

  return { state, refresh, refreshWith, publish };
}
