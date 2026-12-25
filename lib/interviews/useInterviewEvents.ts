"use client";

import { useCallback, useEffect, useState } from "react";
import { logicalDateIn, logicalToday } from "../date";
import { useUserTimeZone } from "../useUserTimeZone";
import { useDataChanged } from "../undo";
import type { InterviewEvent } from "./InterviewEvent";
import { loadInterviewEvents } from "./loadInterviewEvents";

export type EventsState =
  | { status: "loading" }
  | { status: "ready"; events: InterviewEvent[] }
  | { status: "unavailable" }
  | { status: "failed"; reason: string };

/**
 * Every event (loadInterviewEvents), read in the user's zone: `today` is that zone's logical day,
 * which decides how an old callback with no event row reads and whether a date-only event is
 * still ahead. Reloads on any data change (writes call dataChanged, Undo does too).
 */
export function useInterviewEvents() {
  const zone = useUserTimeZone();
  const [state, setState] = useState<EventsState>({ status: "loading" });
  const today = zone ? logicalDateIn(zone) : logicalToday();

  const reload = useCallback(async () => {
    if (zone === undefined) return;
    const res = await loadInterviewEvents({ today: zone ? logicalDateIn(zone) : logicalToday() });
    setState(res.status === "ready" ? { status: "ready", events: res.data } : res);
  }, [zone]);

  useDataChanged(reload);
  useEffect(() => {
    reload();
  }, [reload]);

  return { state, zone: zone ?? null, today, reload };
}
