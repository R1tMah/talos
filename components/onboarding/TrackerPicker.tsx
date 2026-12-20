"use client";

import { GroupIcon } from "@/components/GroupIcon";
import { TabSections } from "@/components/TabSections";
import type { TabKey } from "@/lib/tabs";

/**
 * Onboarding's tracker switches: the same tabs, in the same accordions, as Settings > Tabs, with
 * Seasons listed as always on. Each accordion starts closed, so on a phone the list is a few rows
 * above the dashboard it changes. `suggestedFor` names the area that turned a tracker on, so a
 * suggestion says where it came from; its switch works like any other.
 */
export function TrackerPicker({ isOn, onToggle, disabled, needs, suggestedFor }: {
  isOn: (key: TabKey) => boolean;
  onToggle: (key: TabKey, on: boolean) => void;
  disabled: boolean;
  needs?: (key: TabKey) => string | null;
  suggestedFor?: (key: TabKey) => string | null;
}) {
  return (
    <div className="ob-tab-sections">
      <TabSections
        className="list ob-tabs archived-acc"
        isOn={isOn}
        onToggle={onToggle}
        disabled={disabled}
        needs={needs}
        note={suggestedFor}
        extra={{
          Life: {
            count: 1,
            rows: [
              <div key="Seasons" className="row tracker-row">
                <span className="tracker-row-icon"><GroupIcon name="calendar" size={20} /></span>
                <span className="row-label tracker-row-text">
                  <span>Seasons</span>
                  <span className="tracker-row-desc">A plan for a stretch of time, and how it went.</span>
                </span>
                <span className="row-value">Always on</span>
                <button type="button" role="switch" className="switch" aria-checked aria-label="Seasons on" disabled />
              </div>,
            ],
          },
        }}
      />
    </div>
  );
}
