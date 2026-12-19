"use client";

import { useRef } from "react";
import { tabKeyTarget } from "@/lib/onboarding/tabKeyTarget";

/**
 * The dashboard step's phone switch, as an ARIA tablist: each tab controls the panel with id
 * `${id}-panel`, only the chosen tab is in the Tab order, and the arrow keys move between them.
 * Styled like Segmented, which is a pressed-button group and says nothing about panels.
 */
export function SideTabs<T extends string>({ label, tabs, value, onChange }: {
  label: string;
  tabs: { id: T; label: string }[];
  value: T;
  onChange: (to: T) => void;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div className="seg" role="tablist" aria-label={label}>
      {tabs.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => { refs.current[i] = el; }}
          type="button"
          role="tab"
          id={`${t.id}-tab`}
          aria-selected={t.id === value}
          aria-controls={`${t.id}-panel`}
          tabIndex={t.id === value ? 0 : -1}
          onClick={() => onChange(t.id)}
          onKeyDown={(event) => {
            const to = tabKeyTarget(event.key, i, tabs.length);
            if (to === null) return;
            event.preventDefault();
            refs.current[to]?.focus();
            onChange(tabs[to].id);
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
