"use client";

import { useEffect, useState } from "react";
import { readPushDevice } from "@/lib/readPushDevice";
import { createClient } from "@/utils/supabase/client";
import type { ChecklistFacts } from "./ChecklistFacts";
import { freshTicks } from "./freshTicks";
import { isStandalone } from "./isStandalone";
import { useOnboardingActions } from "./useOnboardingActions";
import type { ChecklistItem, DeviceKind } from "./types";

/**
 * What this device can tell about the checklist (null until read, or while `enabled` is
 * false). A phone also saves what only it can see, the Home Screen and notifications, so the
 * computer's checklist shows them ticked. A failed read counts as not done: an item left
 * unticked is the safe mistake.
 */
export function useChecklistFacts(
  kind: DeviceKind | null,
  saved: readonly ChecklistItem[] | undefined,
  enabled = true,
  onTicked?: () => void,
): ChecklistFacts | null {
  const { store } = useOnboardingActions();
  const [seen, setSeen] = useState<Omit<ChecklistFacts, "saved"> | null>(null);

  useEffect(() => {
    if (!enabled || !kind) return;
    let live = true;
    const db = createClient();
    Promise.all([
      db.from("extension_tokens").select("id").is("revoked_at", null).limit(1).then(({ data }) => (data?.length ?? 0) > 0, () => false),
      db.from("actions").select("id").not("source_text", "is", null).limit(1).then(({ data }) => (data?.length ?? 0) > 0, () => false),
      kind === "phone" ? readPushDevice().then((d) => d.state === "on", () => null) : Promise.resolve(null),
    ]).then(([extensionToken, connectorUsed, pushOn]) => {
      if (live) setSeen({ extensionToken, connectorUsed, pushOn, standalone: kind === "phone" ? isStandalone() : null });
    });
    return () => {
      live = false;
    };
  }, [kind, enabled]);

  const savedKey = (saved ?? []).join();
  useEffect(() => {
    if (!enabled || !seen || saved === undefined) return;
    const fresh = freshTicks(seen, saved);
    if (fresh.length) {
      store.tickChecklist(fresh).then(() => onTicked?.(), () => {});
    }
    // savedKey stands in for `saved`, whose identity changes on every state read.
  }, [enabled, seen, savedKey, onTicked, store]);

  return seen && saved !== undefined ? { ...seen, saved } : null;
}
