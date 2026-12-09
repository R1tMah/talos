import type { WeatherPlace, WeatherSnap } from "@/lib/watch/types";
import { localHour } from "./format";

/**
 * A forecast as of now, in the place's own timezone (the snapshot's, when Open-Meteo worked
 * it out from "auto"): the hours from this one on, and the temperature and sky right now.
 */
export function weatherNow(w: WeatherSnap, p: WeatherPlace, now = new Date()) {
  const tz = w.timezone ?? (p.timezone && p.timezone !== "auto" ? p.timezone : "America/New_York");
  const from = localHour(tz, now);
  const hours = w.hours.filter((h) => h.at >= from);
  // A stale snapshot's "now" is the forecast for this hour, not the reading from hours ago.
  const temp = w.current.at.slice(0, 13) === from.slice(0, 13) ? w.current.temp : hours[0]?.temp ?? w.current.temp;
  return { tz, from, hours, temp, code: hours[0]?.code ?? w.current.code };
}
