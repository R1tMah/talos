"use client";

import { tabKeyTarget } from "@/lib/onboarding/tabKeyTarget";

export function WatchTabs({ id, label, labels, current, onSelect, dots = false }: {
  id: string;
  label: string;
  labels: string[];
  current: number;
  onSelect: (index: number, keyboard: boolean) => void;
  dots?: boolean;
}) {
  return (
    <div className={dots ? "wx-dots" : "cal-tabs"} role="tablist" aria-label={label}>
      {labels.map((name, index) => (
        <button key={index} type="button" role="tab" id={`${id}-tab-${index}`}
          aria-controls={`${id}-panel-${index}`} aria-selected={current === index}
          tabIndex={current === index ? 0 : -1} aria-label={dots ? name : undefined}
          onClick={() => onSelect(index, false)}
          onKeyDown={(event) => {
            const target = tabKeyTarget(event.key, index, labels.length);
            if (target === null) return;
            event.preventDefault();
            event.currentTarget.parentElement?.querySelectorAll("button")[target]?.focus();
            onSelect(target, true);
          }}>
          {dots ? null : name}
        </button>
      ))}
    </div>
  );
}
