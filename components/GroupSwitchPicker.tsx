"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { GroupIcon } from "@/components/GroupIcon";
import { IconCheck } from "@/components/Icons";

/** A group's switch once it holds more than fit as pills: one button naming the current option, opening a sheet of them all. */
export function GroupSwitchPicker({ options, value, onChange }: {
  options: { value: string; label: string; icon?: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <>
      <button
        type="button"
        className="seg group-switch-button"
        aria-haspopup="dialog"
        aria-label={`Switch tracker, currently ${current?.label ?? value}`}
        data-no-swipe=""
        onClick={() => setOpen(true)}
      >
        <span className="group-switch-current">
          <span className="group-switch-label">{current?.label ?? value}</span>
          <span aria-hidden="true">▾</span>
        </span>
      </button>
      {open && (
        // Portalled: SwipeNav transforms the page while swiping, which would carry a fixed sheet with it.
        <Sheet title="Switch tracker" onClose={() => setOpen(false)} portal>
          <ul className="group-switch-list" role="radiogroup" aria-label="Trackers in this group">
            {options.map((o) => {
              const on = o.value === value;
              return (
                <li key={o.value}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={on}
                    className="group-switch-option"
                    onClick={() => {
                      setOpen(false);
                      onChange(o.value);
                    }}
                  >
                    <span className="group-switch-icon" aria-hidden="true">{o.icon && <GroupIcon name={o.icon} size={20} />}</span>
                    <span className="group-switch-label">{o.label}</span>
                    <span className="group-switch-tick" aria-hidden="true">{on && <IconCheck size={18} />}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Sheet>
      )}
    </>
  );
}
