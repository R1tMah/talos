"use client";

import { useEffect, useState } from "react";
import { entriesSince } from "@/lib/onboarding/entriesSince";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";
import { createClient } from "@/utils/supabase/client";

const RETURNING_KEY = "talos.chatReturning";

function readCachedReturning(): boolean {
  try {
    return localStorage.getItem(RETURNING_KEY) === "1";
  } catch {
    return false;
  }
}

/** Records on this device that the signed-in user has already logged, avoiding a New User flash. */
export function markChatReturning(): void {
  try {
    localStorage.setItem(RETURNING_KEY, "1");
  } catch {}
}

/**
 * Loads the empty-Chat context when the thread has 0 messages:
 * - whether this user is new (`firstLogAt` null and no prior `message_log` / entries)
 * - saved meals ordered by most recently logged first
 * - custom journal names
 */
export function useChatEmptyData(enabled: boolean, needSavedMeals: boolean) {
  const { state: onboarding } = useOnboardingState();
  const [cachedReturning, setCachedReturning] = useState(false);
  const [checkedPrior, setCheckedPrior] = useState<boolean | null>(null);
  const [savedMeals, setSavedMeals] = useState<{ name: string }[]>([]);
  const [customJournals, setCustomJournals] = useState<{ name: string }[]>([]);

  useEffect(() => {
    setCachedReturning(readCachedReturning());
  }, []);

  useEffect(() => {
    if (onboarding?.firstLogAt) markChatReturning();
  }, [onboarding?.firstLogAt]);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const db = createClient();

    const mealsPromise = needSavedMeals
      ? Promise.all([
          db.from("saved_meals").select("name").is("deleted_at", null).order("name"),
          db.from("food_log").select("saved_meal_name").is("deleted_at", null).not("saved_meal_name", "is", null).order("created_at", { ascending: false }).limit(20),
        ]).then(([mealsRes, recentRes]) => {
          const all = mealsRes.data ?? [];
          const recentNames: string[] = [];
          for (const r of recentRes.data ?? []) {
            const n = r.saved_meal_name?.trim();
            if (n && !recentNames.some((x) => x.toLowerCase() === n.toLowerCase())) recentNames.push(n);
          }
          const rank = new Map(recentNames.map((n, i) => [n.toLowerCase(), i]));
          return [...all].sort((a, b) => (rank.get(a.name.toLowerCase()) ?? 999) - (rank.get(b.name.toLowerCase()) ?? 999));
        })
      : Promise.resolve([] as { name: string }[]);

    const journalsPromise = db
      .from("journals")
      .select("name")
      .is("deleted_at", null)
      .order("position")
      .order("id")
      .then((r) => r.data ?? []);

    const needPriorCheck = !cachedReturning && !onboarding?.firstLogAt;
    const priorPromise = needPriorCheck
      ? Promise.all([
          db.from("message_log").select("id", { count: "exact", head: true }),
          entriesSince(new Date(0).toISOString()),
        ]).then(([msgRes, hasEntries]) => {
          if (msgRes.error && hasEntries === null) return false;
          return (msgRes.count ?? 0) > 0 || hasEntries === true;
        })
      : Promise.resolve(true);

    Promise.all([mealsPromise, journalsPromise, priorPromise])
      .then(([meals, journals, hasPrior]) => {
        if (!live) return;
        setSavedMeals(meals);
        setCustomJournals(journals);
        if (hasPrior) markChatReturning();
        setCheckedPrior(hasPrior);
      })
      .catch(() => {
        if (!live) return;
        setCheckedPrior((prev) => prev ?? false);
      });

    return () => {
      live = false;
    };
  }, [enabled, needSavedMeals, cachedReturning, onboarding?.firstLogAt]);

  const returning = cachedReturning || Boolean(onboarding?.firstLogAt) || checkedPrior === true;
  const isNewUser = returning ? false : checkedPrior === false ? true : null;

  return { isNewUser, savedMeals, customJournals };
}
