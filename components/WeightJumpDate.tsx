"use client";

import { useEffect, useRef } from "react";

const valid = (el: HTMLInputElement) => (el.value && el.value >= el.min && el.value <= el.max ? el.value : null);

/**
 * Go to date: a native date field limited to the first and last weigh-in. A date picked with
 * the picker jumps at once. A typed date jumps on Enter, because the browser reports every
 * half-typed year ("0002", "0020"…) as a change, and leaving the field doesn't jump, so the
 * page never scrolls away from where keyboard focus went.
 */
export function WeightJumpDate({ min, max, onPick }: { min: string; max: string; onPick: (date: string) => void }) {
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
      const v = valid(el);
      if (!v) return;
      if (typing.current) typed.current = v;
      else pick.current(v);
    };
    el.addEventListener("change", onChange);
    return () => el.removeEventListener("change", onChange);
  }, []);

  const commit = () => {
    const v = typed.current ?? valid(ref.current!);
    typing.current = false;
    typed.current = null;
    if (v) pick.current(v);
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
            commit();
          } else if (e.key !== "Tab" && e.key !== "Shift") typing.current = true;
        }}
        onPointerDown={() => {
          typing.current = false;
        }}
        onBlur={() => {
          typing.current = false;
          typed.current = null;
        }}
      />
    </label>
  );
}
