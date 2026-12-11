"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { FEATURES_CHANGED } from "./announceFeatures";
import { FEATURES, type Feature } from "./Feature";

/**
 * The signed-in user's switches that are on; null until read, or when the read fails.
 * Screens hide a feature only once it's known to be off, so the owner (every switch on)
 * never sees a tab blink in. The server refuses an off feature whatever this says.
 */
export function useFeatures() {
  const [on, setOn] = useState<ReadonlySet<Feature> | null>(null);
  useEffect(() => {
    let live = true;
    const read = () =>
      createClient().from("user_features").select("feature, enabled").then(({ data, error }) => {
        if (!live) return;
        setOn(error || !data ? null : new Set(data.filter((r) => r.enabled).map((r) => r.feature as Feature).filter((f) => FEATURES.includes(f))));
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

