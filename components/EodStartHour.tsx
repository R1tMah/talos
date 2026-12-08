"use client";

import { useState } from "react";
import { DEFAULT_EOD_FROM_HOUR, EOD_FROM_HOURS, isEodFromHour } from "@/lib/eod";
import { hourLabel } from "@/lib/email/weekly";
import { settingsApi } from "@/lib/settingsData";
import { useEodFromHour } from "@/lib/useEodFromHour";
import { LoadFailed } from "./LoadFailed";

/** Settings > End of day: the hour Chat's EOD button appears. Saves on change. */
export function EodStartHour() {
  const { hour, failed, reload } = useEodFromHour();
  const [picked, setPicked] = useState<number | null>(null);
  const [notice, setNotice] = useState("");

  if (hour === null) return failed ? <LoadFailed onRetry={reload} /> : null;
  const shown = picked ?? hour;

  const save = async (h: number) => {
    setPicked(h);
    setNotice("");
    const r = await settingsApi.update({ eod_from_hour: h });
    if (r.status === "saved" || r.status === "unchanged") return;
    setNotice(r.status === "invalid" ? r.detail : "Failed to save.");
    setPicked(null); // back to the hour that's saved
  };

  return (
    <>
      <div className="card list">
        <label className="row">
          <span className="row-label">EOD button from</span>
          <select
            className="row-select"
            value={shown}
            onChange={(e) => {
              const h = Number(e.target.value);
              if (isEodFromHour(h)) save(h);
            }}
          >
            {EOD_FROM_HOURS.map((h) => (
              <option key={h} value={h}>
                {hourLabel(h)}
                {h === DEFAULT_EOD_FROM_HOUR ? " (default)" : ""}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="faint eod-help">
        The button shows at the top of Chat from then until the day changes at 4 AM. Typing <b>EOD</b> works at any hour.
      </p>
      {notice && (
        <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
          {notice}
        </p>
      )}
    </>
  );
}
