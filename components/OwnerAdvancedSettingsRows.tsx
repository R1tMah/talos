"use client";

import { SettingsRow } from "@/components/SettingsRow";
import type { SettingsData } from "@/lib/settingsData";
import { useAdvancedSettingsRows } from "@/lib/useAdvancedSettingsRows";

export function OwnerAdvancedSettingsRows({ data }: { data: SettingsData | null }) {
  const { trackerRows, appearance, appRows } = useAdvancedSettingsRows(true, data, true);

  return (
    <>
      <div className="card list">
        <SettingsRow {...appearance} />
        {appRows.map((row) => <SettingsRow key={row.href} {...row} />)}
      </div>
      <div className="card list">
        {Object.values(trackerRows).map((row) => <SettingsRow key={row.href} {...row} />)}
      </div>
    </>
  );
}
