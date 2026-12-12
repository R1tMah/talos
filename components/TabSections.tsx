"use client";

import type { ReactNode } from "react";
import { IconChevron } from "@/components/Icons";
import { TAB_SECTIONS } from "@/lib/tabSections";
import { tabLabel, type TabKey } from "@/lib/tabs";

/**
 * The hideable tabs as accordions, one per section, each closed until tapped and saying how many
 * of its tabs are on. `extra` adds rows to a section by title (onboarding's always-on Weight and
 * Nutrition under Health). The caller decides what a switch does.
 */
export function TabSections({
  isOn,
  onToggle,
  disabled = false,
  value,
  extra = {},
  className = "card list archived-acc",
}: {
  isOn: (key: TabKey) => boolean;
  onToggle: (key: TabKey, on: boolean) => void;
  disabled?: boolean;
  /** Text beside a switch ("Shown", "Archived"), if any. */
  value?: (on: boolean) => string;
  extra?: Record<string, { rows: ReactNode; count: number }>;
  className?: string;
}) {
  return (
    <>
      {TAB_SECTIONS.map((s) => {
        const more = extra[s.title];
        const on = s.keys.filter(isOn).length + (more?.count ?? 0);
        const total = s.keys.length + (more?.count ?? 0);
        return (
          <details key={s.title} className={className}>
            <summary>
              <span className="label">{s.title}</span>
              <span className="row-value" style={{ marginLeft: "auto", marginRight: "var(--s-2)" }}>
                {on} of {total} on
              </span>
              <IconChevron />
            </summary>
            {more?.rows}
            {s.keys.map((key) => {
              const label = tabLabel(key);
              const shown = isOn(key);
              return (
                <div key={key} className="row">
                  <span className="row-label">{label}</span>
                  {value && <span className="row-value">{value(shown)}</span>}
                  <button
                    type="button"
                    role="switch"
                    className="switch"
                    aria-checked={shown}
                    aria-label={`${label} on`}
                    disabled={disabled}
                    onClick={() => onToggle(key, shown)}
                  />
                </div>
              );
            })}
          </details>
        );
      })}
    </>
  );
}
