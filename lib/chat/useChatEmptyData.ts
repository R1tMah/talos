"use client";

import { useCallback, useEffect, useState } from "react";
import { loadRecentSavedMeals } from "./loadRecentSavedMeals";
import { loadRecentExamples } from "./loadRecentExamples";
import { entriesSince } from "@/lib/onboarding/entriesSince";
import { useDataChanged } from "@/lib/undo";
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
export function useChatEmptyData(enabled: boolean, trackers: Parameters<typeof loadRecentExamples>[1]) {
  const { state: onboarding } = useOnboardingState();
  const [cachedReturning, setCachedReturning] = useState(false);
  const [checkedPrior, setCheckedPrior] = useState<boolean | null>(null);
  const [savedMeals, setSavedMeals] = useState<{ name: string }[]>([]);
  const [recent, setRecent] = useState<Awaited<ReturnType<typeof loadRecentExamples>> | null>(null);
  const [ready, setReady] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const refreshExamples = useCallback(() => setRefresh((value) => value + 1), []);
  useDataChanged(refreshExamples);
  const { weight, applications, leetcode, experiences, spending, nutrition, personal, aiOff } = trackers;

  useEffect(() => {
    setCachedReturning(readCachedReturning());
  }, []);

  useEffect(() => {
    if (onboarding?.firstLogAt) markChatReturning();
  }, [onboarding?.firstLogAt]);

  useEffect(() => {
    setReady(false);
    if (!enabled) return;
    let live = true;
    const db = createClient();

    const mealsPromise = nutrition ? loadRecentSavedMeals(db) : Promise.resolve([]);

    const examplesPromise = loadRecentExamples(db, { weight, applications, leetcode, experiences, spending, nutrition, personal, aiOff });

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

    Promise.all([mealsPromise, examplesPromise, priorPromise])
      .then(([meals, examples, hasPrior]) => {
        if (!live) return;
        setSavedMeals(meals);
        setRecent(examples);
        if (hasPrior) markChatReturning();
        setCheckedPrior(hasPrior);
        setReady(true);
      })
      .catch(() => {
        if (!live) return;
        setCheckedPrior((prev) => prev ?? false);
        setReady(true);
      });

    return () => {
      live = false;
    };
  }, [enabled, weight, applications, leetcode, experiences, spending, nutrition, personal, aiOff, cachedReturning, onboarding?.firstLogAt, refresh]);

  const returning = cachedReturning || Boolean(onboarding?.firstLogAt) || checkedPrior === true;
  const isNewUser = returning ? false : checkedPrior === false ? true : null;

  return { ready, isNewUser, savedMeals, customJournals: recent?.customJournals ?? [], messages: recent?.messages, personalLastUsed: recent?.personalLastUsed };
}
