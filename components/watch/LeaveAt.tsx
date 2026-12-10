"use client";

// "What if I leave at…" on the train card: pick a time, see the scheduled trains you'd catch.

import { useCallback, useEffect, useRef, useState } from "react";
import { watchApi } from "@/lib/watch/data";
import { defaultLeaveTime } from "@/lib/watch/leave/defaultLeaveTime";
import { leaveHeadline } from "@/lib/watch/leave/leaveHeadline";
import { noTrainsText } from "@/lib/watch/leave/noTrainsText";
import { rideText } from "@/lib/watch/leave/rideText";
import { wallClock } from "@/lib/watch/leave/wallClock";
import type { LeavePlan } from "@/lib/watch/types";

export function LeaveAt({ sourceId, timezone, flip }: { sourceId: string; timezone: string; flip: boolean }) {
  const [at, setAt] = useState(() => defaultLeaveTime(timezone, new Date()));
  const [plan, setPlan] = useState<LeavePlan | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    if (!/^\d\d:\d\d$/.test(at)) return;
    const n = ++latest.current;
    setLoading(true);
    setPlan(null);
    const r = await watchApi.leaveAt(sourceId, at, flip);
    if (n !== latest.current) return; // a newer time was picked while this one loaded
    setLoading(false);
    // A failed answer replaces the old one: an earlier time's trains must not pass for this one's.
    if ("error" in r) {
      setPlan(null);
      setFailed(true);
    } else {
      setPlan(r);
      setFailed(false);
    }
  }, [sourceId, at, flip]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="leave-at">
      <label className="leave-pick">
        <span className="faint">Leave at</span>
        <input type="time" className="input" value={at} step={300} onChange={(e) => setAt(e.target.value)} />
      </label>
      {failed ? (
        <p className="watch-fallback">
          Couldn't load the schedule.{" "}
          <button type="button" className="btn btn-sm" onClick={load} disabled={loading}>Retry</button>
        </p>
      ) : plan ? (
        <>
          <p className="leave-head">
            {leaveHeadline(plan)}
            <span className="faint"> · {plan.label || "Leg"} toward {plan.destination}</span>
          </p>
          {plan.trains.length ? (
            <ul className="leave-trains">
              {plan.trains.map((t) => (
                <li key={t.trip} className="leave-train">
                  <span className="num"><b>{wallClock(t.departs)}</b> from {plan.board}</span>
                  <span className="num">→ {plan.destination} {wallClock(t.arrives)}</span>
                  <span className="faint num">
                    {rideText(t.departs, t.arrives)}
                    {t.live && ` · live ${wallClock(t.live)}`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted watch-empty">{noTrainsText(plan.tomorrow)}</p>
          )}
          <p className="watch-foot faint">Scheduled times from the MBTA timetable, not live predictions.</p>
        </>
      ) : (
        <p className="faint watch-empty">Loading…</p>
      )}
    </div>
  );
}
