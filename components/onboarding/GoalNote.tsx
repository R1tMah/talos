"use client";

import { useLayoutEffect, useRef } from "react";
import { IconX } from "@/components/Icons";

/** One season goal: a note that grows with what's typed, and × to remove it (none for the last one left). */
export function GoalNote({ n, value, placeholder, onChange, onRemove }: {
  n: number;
  value: string;
  placeholder?: string;
  onChange: (text: string) => void;
  onRemove?: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const ta = ref.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${ta.scrollHeight + 2}px`; // + the borders, which scrollHeight leaves out
  }, [value]);

  return (
    <div className="ob-goal">
      <textarea ref={ref} className="input" rows={1} aria-label={`Goal ${n}`} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      {onRemove && (
        <button type="button" className="icon-btn" aria-label={`Remove goal ${n}`} onClick={onRemove}>
          <IconX size={16} />
        </button>
      )}
    </div>
  );
}
