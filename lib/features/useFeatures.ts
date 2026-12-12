"use client";

import { useEffect, useSyncExternalStore } from "react";
import { lastKnownSet } from "@/lib/lastKnownSet";
import { createClient } from "@/utils/supabase/client";
import { FEATURES_CHANGED } from "./announceFeatures";
import { FEATURES, type Feature } from "./Feature";

const store = lastKnownSet<Feature>("talos.features");

/**
 * The signed-in user's switches that are on: the last answer on this device (lastKnownSet)
 * until the fresh read lands, and null only before the first read ever succeeds here.
 * Screens hide a feature only once it's known to be off, so the owner (every switch on)
 * never sees a tab blink in. The server refuses an off feature whatever this says.
 */
export function useFeatures() {
  const on = useSyncExternalStore(store.subscribe, store.get, () => null);
  useEffect(() => {
    let live = true;
    const read = () =>
      createClient().from("user_features").select("feature, enabled").then(({ data, error }) => {
        if (!live) return;
        if (error || !data) return;
        const on = new Set(data.filter((r) => r.enabled).map((r) => r.feature as Feature).filter((f) => FEATURES.includes(f)));
        store.set(on);
        // The pre-paint class (app/layout.tsx) has to follow a switch turned on or off later.
        document.documentElement.classList.toggle("no-plaid", !on.has("plaid"));
      });
    read();
    window.addEventListener(FEATURES_CHANGED, read);
    return () => {
      live = false;
      window.removeEventListener(FEATURES_CHANGED, read);
    };
  }, []);
  return on;
}

