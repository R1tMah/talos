"use client";

import { TabSections } from "@/components/TabSections";
import type { TabKey } from "@/lib/tabs";

/**
 * Onboarding's tracker switches: the same tabs, in the same accordions, as Settings > Tabs, with
 * Seasons listed as always on. Each accordion starts closed, so on a phone the list is a few rows
 * above the dashboard it changes.
 */
export function TrackerPicker({ isOn, onToggle, disabled }: { isOn: (key: TabKey) => boolean; onToggle: (key: TabKey, on: boolean) => void; disabled: boolean }) {
  return (
    <div className="ob-tab-sections">
      <TabSections
        className="list ob-tabs archived-acc"
        isOn={isOn}
        onToggle={onToggle}
        disabled={disabled}
        extra={{
          Life: {
            count: 1,
            rows: [
              <div key="Seasons" className="row">
                <span className="row-label">Seasons</span>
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
