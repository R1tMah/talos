"use client";

// Adding a weather source: a name, then a place picked from the search, whose preview's Add
// saves it. Once it exists, more places are added in its Locations list.

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import type { SourceInput, WatchSource } from "@/lib/watch/data";
import type { PlaceHit, WeatherSnap } from "@/lib/watch/types";
import { PlaceSearch } from "./PlaceSearch";
import { sourceProblem } from "./sourceProblem";

export function WeatherAddForm({ source, onSubmit, onClose }: {
  source: Pick<WatchSource, "title" | "config" | "enabled" | "everyMinutes">;
  onSubmit: (v: SourceInput) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(source.title);
  const [error, setError] = useState<string | null>(null);

  const add = async (hit: PlaceHit, snap: WeatherSnap) => {
    const problem = sourceProblem("weather", { title, every: source.everyMinutes, place: hit.name, lat: hit.lat, lon: hit.lon });
    setError(problem);
    if (problem) return false;
    onSubmit({
      title: title.trim(), enabled: source.enabled, everyMinutes: source.everyMinutes,
      config: { ...source.config, place: hit.name, lat: hit.lat, lon: hit.lon, timezone: snap.timezone ?? "auto" },
    });
    return true;
  };

  return (
    <Sheet title="Add weather" onClose={onClose}>
      <div className="cal-form">
        <label className="field">
          <span className="label">Name</span>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        {error && <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>{error}</p>}
        <span className="label">Place</span>
        <PlaceSearch saved={new Set()} onAdd={add} onShow={() => {}}>
          <p className="faint" style={{ margin: 0 }}>Search for the place to show the weather for. You can add more places later, in its Locations.</p>
        </PlaceSearch>
      </div>
    </Sheet>
  );
}
