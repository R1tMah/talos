"use client";

import { Fragment, type ReactNode } from "react";
import { GroupIcon } from "@/components/GroupIcon";
import { IconChevron } from "@/components/Icons";
import { TRACKER_INFO } from "@/lib/TRACKER_INFO";
import { tabLabel, type TabKey } from "@/lib/tabs";
import { useIsOwner } from "@/lib/useIsOwner";
import { visibleTabSections } from "@/lib/visibleTabSections";

/**
 * The hideable tabs as accordions, one per section, each closed until tapped and saying how many
 * of its tabs are on. `extra` adds rows to a section by title (onboarding's always-on Weight and
 * Nutrition under Health). Each row shows the tracker's icon and what it keeps (TRACKER_INFO), and
 * `needs` can add what it still needs (Chess's username), and `note` a line under that (onboarding's
 * "Suggested for …"). A section's own note (lib/tabSections.ts) shows under its title, closed or
 * open. A section's `nested` tabs sit indented under their parent (LeetCode and the mocks under
 * Preparation), with the section's `nestedNote` above them. The caller decides what a switch
 * does. The owner's own tabs (lib/ownerOnlyTabs.ts) are listed for the owner alone.
 */
export function TabSections({
  isOn,
  onToggle,
  disabled = false,
  value,
  needs,
  note,
  extra = {},
  className = "card list archived-acc",
}: {
  isOn: (key: TabKey) => boolean;
  onToggle: (key: TabKey, on: boolean) => void;
  disabled?: boolean;
  /** Text beside a switch ("Shown", "Archived"), if any. */
  value?: (on: boolean) => string;
  needs?: (key: TabKey) => string | null;
  note?: (key: TabKey) => string | null;
  extra?: Record<string, { rows: ReactNode; count: number }>;
  className?: string;
}) {
  const owner = useIsOwner();
  const nestedIn = (s: { nested?: Partial<Record<TabKey, TabKey[]>> }, key: TabKey) => Object.values(s.nested ?? {}).some((keys) => keys?.includes(key));
  function row(key: TabKey) {
    const label = tabLabel(key);
    const shown = isOn(key);
    const need = needs?.(key);
    const extraLine = note?.(key);
    return (
      <div key={key} className="row tracker-row">
        <span className="tracker-row-icon"><GroupIcon name={TRACKER_INFO[key].icon} size={20} /></span>
        <span className="row-label tracker-row-text">
          <span>{label}</span>
          <span className="tracker-row-desc">{TRACKER_INFO[key].description}</span>
          {need && <span className="tracker-row-desc">{need}</span>}
          {extraLine && <span className="tracker-row-note">{extraLine}</span>}
        </span>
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
  }
  return (
    <>
      {visibleTabSections(owner).map((s) => {
        const more = extra[s.title];
        const on = s.keys.filter(isOn).length + (more?.count ?? 0);
        const total = s.keys.length + (more?.count ?? 0);
        return (
          <details key={s.title} className={className}>
            <summary>
              <span className="tab-section-head">
                <span className="label">{s.title}</span>
                {s.note && <span className="tracker-row-desc">{s.note}</span>}
              </span>
              <span className="row-value" style={{ marginLeft: "auto", marginRight: "var(--s-2)", paddingLeft: "var(--s-2)", flexShrink: 0, whiteSpace: "nowrap" }}>
                {on} of {total} on
              </span>
              <IconChevron />
            </summary>
            {more?.rows}
            {s.keys.filter((key) => !nestedIn(s, key)).map((key) => {
              const children = s.nested?.[key] ?? [];
              return (
                <Fragment key={key}>
                  {row(key)}
                  {children.length > 0 && (
                    <div className="tracker-nested" role="group" aria-label={`Inside ${tabLabel(key)}`}>
                      {s.nestedNote && <p className="tracker-nested-note">{s.nestedNote}</p>}
                      {children.map(row)}
                    </div>
                  )}
                </Fragment>
              );
            })}
          </details>
        );
      })}
    </>
  );
}
