"use client";

import { useEffect, useRef } from "react";

/**
 * Go to date: a native date field limited to the first and last weigh-in. A date picked with
 * the picker jumps at once. Typed dates jump on Enter or when leaving the field, because the
 * browser reports every half-typed year ("0002", "0020"…) as a change.
 */
export function WeightJumpDate({ min, max, onPick }: { min: string; max: string; onPick: (date: string, focus: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const typing = useRef(false);
  const typed = useRef<string | null>(null);
  const pick = useRef(onPick);
  useEffect(() => {
    pick.current = onPick;
  }, [onPick]);

  // The native change event, not React's onChange (input): iOS fires input on every wheel turn.
  useEffect(() => {
    const el = ref.current!;
    const onChange = () => {
      const v = el.value;
      if (!v || v < el.min || v > el.max) return;
      if (typing.current) typed.current = v;
      else pick.current(v, true);
    };
    el.addEventListener("change", onChange);
    return () => el.removeEventListener("change", onChange);
  }, []);

  const commit = (focus: boolean) => {
    const v = typed.current;
    typing.current = false;
    typed.current = null;
    if (v) pick.current(v, focus);
  };

  return (
    <label className="weight-history-date">
      <span className="faint">Go to</span>
      <input
        ref={ref}
        type="date"
        min={min}
        max={max}
        aria-label="Go to date"
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit(true);
          } else if (e.key !== "Tab" && e.key !== "Shift") typing.current = true;
        }}
        onPointerDown={() => {
          typing.current = false;
        }}
        onBlur={() => commit(false)}
      />
    </label>
  );
}
