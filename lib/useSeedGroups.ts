"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { runSeed } from "./runSeed";
import { seedAndReload } from "./seedAndReload";
import { seedPlan } from "./seedGroups";
import { seedNeeded } from "./seedNeeded";
import type { TrackerGroup } from "./trackerGroup";

/**
 * The first Home load of an account turns the old multi-tab screens into groups (lib/seedGroups.ts).
 * It waits for everything the plan depends on, runs once per page load, and saves each group
 * through save_tracker_group with the order, like any group change. If a step fails, most likely
 * because another device got there first (a card can only be in one group), nothing is shown: the
 * order and groups are read again, and whatever state they're in is what Home shows. Only a
 * finished run saves the marker, so a run that stopped halfway continues on the next load.
 * `pending` is true until it's done, so Home doesn't flash the unseeded cards first. `off` never
 * runs it (the onboarding preview, which writes nothing).
 */
export function useSeedGroups({ ready, off, order, groups, customJournalIds, canHave, replaceOrder, reloadGroups }: {
  ready: boolean;
  off?: boolean;
  order: string[] | null;
  groups: TrackerGroup[] | null;
  customJournalIds: string[];
  canHave: (card: string) => boolean;
  replaceOrder: (next: string[]) => void;
  reloadGroups: () => Promise<boolean>;
}) {
  const [finished, setFinished] = useState(false);
  const started = useRef(false);
  const needed = seedNeeded(order, off);

  useEffect(() => {
    if (!ready || !order || !groups || !needed || started.current) return;
    started.current = true;
    void (async () => {
      const plan = seedPlan({ order, groups, customJournalIds, canHave, newId: () => crypto.randomUUID() });
      await seedAndReload({ run: () => runSeed(createClient(), plan), reloadGroups, replaceOrder });
      setFinished(true);
    })();
  }, [ready, order, groups, needed, customJournalIds, canHave, replaceOrder, reloadGroups]);

  return { pending: needed && !finished };
}
