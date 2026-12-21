"use client";

import { useEffect, useRef, useState } from "react";
import { homeTimingLine } from "./homeTimingLine";
import { IS_STAGING } from "./isStaging";

/**
 * A diagnostic for the owner, on talos-staging and in development only: performance marks for
 * Home's mount, its first cards and every read fresh (visible in the Performance panel), and one
 * console line once both are known. `warm` is whether the dashboard opened from the last known
 * layout; `seeding` whether the first-load grouping is running.
 */
export function useHomeTiming({ on, drawn, fresh, warm, seeding }: { on: boolean; drawn: boolean; fresh: boolean; warm: boolean; seeding: boolean }) {
  const enabled = on && (IS_STAGING || process.env.NODE_ENV === "development");
  const [mount] = useState(() => (typeof performance === "undefined" ? 0 : performance.now()));
  const seen = useRef({ warm, seeded: false, marked: false, firstCards: null as number | null, logged: false });
  if (seeding) seen.current.seeded = true;

  useEffect(() => {
    const s = seen.current;
    if (!enabled || s.logged) return;
    if (!s.marked) performance.mark("home:mount", { startTime: mount });
    s.marked = true;
    if (drawn && s.firstCards === null) {
      performance.mark("home:first-cards");
      s.firstCards = performance.measure("home first cards", "home:mount", "home:first-cards").duration;
    }
    if (drawn && fresh) {
      performance.mark("home:fresh");
      const f = performance.measure("home fresh", "home:mount", "home:fresh").duration;
      s.logged = true;
      console.info(homeTimingLine({ firstCards: s.firstCards!, fresh: f, seeded: s.seeded, warm: s.warm }));
    }
  }, [enabled, mount, drawn, fresh]);
}
