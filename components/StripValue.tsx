"use client";

import { useRef, type ReactNode } from "react";
import { useFitWidth } from "@/lib/useFitWidth";

/** A summary cell's big number, shrunk to fit its cell rather than broken or run past it. */
export function StripValue({ value, unit }: { value: ReactNode; unit?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useFitWidth(ref, "var(--t-xl)", typeof value === "object" ? value : `${value}|${unit ?? ""}`);
  return (
    <span ref={ref} className="strip-value num">
      {value}
      {unit && <small>{unit}</small>}
    </span>
  );
}
