"use client";

import { useMemo } from "react";
import { deviceTimezone } from "@/lib/deviceTimezone";
import { timeZoneChoices } from "@/lib/interviews/timeZoneChoices";
import { EventField } from "./EventField";

export interface WhenValues {
  date: string;
  time: string;
  timeZone: string;
}

const allZones = (): string[] => {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return [];
  }
};

/**
 * Date, an optional time, and the zone that time is in: the user's own (Settings) unless they
 * pick another, for an interview held in another city. No time: a date-only event.
 */
export function EventWhenFields({
  value, onChange, userZone, dateRequired = true,
}: {
  value: WhenValues;
  onChange: (v: WhenValues) => void;
  userZone: string | null;
  dateRequired?: boolean;
}) {
  const zones = useMemo(() => timeZoneChoices(userZone, deviceTimezone(), allZones()), [userZone]);
  return (
    <>
      <EventField label="Date">
        <input className="input num" type="date" required={dateRequired} value={value.date} onChange={(e) => onChange({ ...value, date: e.target.value })} />
      </EventField>
      <EventField label="Time (optional)">
        <input className="input num" type="time" value={value.time} onChange={(e) => onChange({ ...value, time: e.target.value })} />
      </EventField>
      {value.time && (
        <EventField
          label="Time zone"
          full
          hint={value.timeZone && userZone && value.timeZone !== userZone ? `Your own zone is ${userZone}; the time will show in both.` : undefined}
        >
          <select className="input" value={value.timeZone} onChange={(e) => onChange({ ...value, timeZone: e.target.value })}>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z === userZone ? `${z} (yours)` : z}
              </option>
            ))}
          </select>
        </EventField>
      )}
    </>
  );
}
