"use client";

import { useEffect, useRef } from "react";
import { onboardingStore } from "./onboardingStore";
import { startOfToday } from "./startOfToday";

/**
 * While `active`, asks every 3 seconds whether today's first entry exists, and calls `onFound`
 * once when it does. Paused while the app is in the background (the connector path sends
 * people to Claude or Gemini), and checked again the moment it's back. If `onFound` fails (its
 * save didn't go through), polling carries on, so it's tried again.
 */
export function useFirstEntryPoll(active: boolean, onFound: () => void | Promise<void>) {
  const found = useRef(onFound);
  useEffect(() => {
    found.current = onFound;
  });

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let busy = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const since = startOfToday();
    // A hidden page stops the loop; coming back starts it again. `busy` keeps a return to the
    // foreground mid-read from starting a second loop.
    const check = async () => {
      if (stopped || busy || document.visibilityState !== "visible") return;
      clearTimeout(timer);
      busy = true;
      const has = await onboardingStore.hasFirstEntry(since);
      busy = false;
      if (stopped) return;
      if (has) {
        busy = true;
        const ok = await Promise.resolve().then(() => found.current()).then(() => true, () => false);
        busy = false;
        if (ok || stopped) {
          stopped = true;
          return;
        }
      }
      timer = setTimeout(check, 3000);
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [active]);
}
