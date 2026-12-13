"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { takeArrival } from "./takeArrival";

/**
 * True for the TALOS page's first render after setup ends, so it can play its entrance. A layout
 * effect, so the class is on before the first paint and the cards never flash in unanimated.
 * Dropped once the entrance is over, so cards that mount later don't replay it.
 */
export function useArrival() {
  const [arrived, setArrived] = useState(false);
  useLayoutEffect(() => {
    if (takeArrival(sessionStorage)) setArrived(true);
  }, []);
  useEffect(() => {
    if (!arrived) return;
    const t = setTimeout(() => setArrived(false), 1200);
    return () => clearTimeout(t);
  }, [arrived]);
  return arrived;
}
