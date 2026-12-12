"use client";

// The weather search and live forecasts, from /api/watch/weather. Nothing here is stored:
// only the default place's snapshot is, by the refresh job.

import type { PlaceHit, WeatherSnap } from "./types";

/** A place's forecast: loaded, failed, or null while loading. */
export type Forecast = WeatherSnap | { error: string } | null;

async function get<T>(params: Record<string, string>): Promise<T | { error: string }> {
  try {
    const res = await fetch(`/api/watch/weather?${new URLSearchParams(params)}`, { cache: "no-store" });
    return (await res.json()) as T | { error: string };
  } catch {
    return { error: "offline" };
  }
}

export const weatherApi = {
  /** Places matching `q`, nearest to `near` first when given. */
  search: (q: string, near?: { lat: number; lon: number }) =>
    get<{ places: PlaceHit[] }>(near ? { q, lat: String(near.lat), lon: String(near.lon) } : { q }),

  forecast: (p: { place: string; lat: number; lon: number }) =>
    get<WeatherSnap>({ lat: String(p.lat), lon: String(p.lon), place: p.place }),

  /** The forecast if it loaded. */
  ready: (f: Forecast | undefined): WeatherSnap | null => (f && !("error" in f) ? f : null),
};
