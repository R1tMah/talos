"use client";

import { useEffect } from "react";

/**
 * Where a jump went instead, when the asked week had no weigh-ins. Floats at the top of the screen
 * (a shown week lands below it, and the last row of a list can sit at the bottom), so it's still
 * on screen after the list scrolls, and clears itself. The live region stays mounted so
 * screen readers announce each new note; `n` tells a repeat of the same note apart.
 */
export function WeightJumpNote({ note, onDone }: { note: { text: string; n: number } | null; onDone: () => void }) {
  useEffect(() => {
    if (!note) return;
    const t = window.setTimeout(onDone, 6000);
    return () => window.clearTimeout(t);
  }, [note, onDone]);

  return (
    <p role="status" className={`weight-history-jump${note ? " on" : ""}`}>
      {note?.text}
    </p>
  );
}
