"use client";

import { useEffect, useRef, useState } from "react";
import { weatherApi, type Forecast } from "@/lib/watch/weatherApi";
import { weatherPlaces } from "@/lib/watch/weatherPlaces";
import type { PlaceHit, WeatherSnap } from "@/lib/watch/types";
import { PlaceForecast } from "./PlaceForecast";

/**
 * The search box at the top of the Locations list. Typing shows matching places in place
 * of `children` (the saved ones); picking one previews its forecast with Cancel / Add, or
 * Show when it's already saved.
 */
export function PlaceSearch({ near, saved, onAdd, onShow, children }: {
  /** Ranks the nearest matches first; a new card has nowhere to be near yet. */
  near?: { lat: number; lon: number };
  saved: Set<string>;
  onAdd: (hit: PlaceHit, snap: WeatherSnap) => Promise<boolean>;
  onShow: (hit: PlaceHit) => void;
  children: React.ReactNode;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<PlaceHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ hit: PlaceHit; snap: Forecast } | null>(null);
  const [busy, setBusy] = useState(false);
  const asked = useRef(0);

  // Search as you type, a beat after the last key; only the latest answer counts.
  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) {
      asked.current++;
      setHits(null);
      setFailed(null);
      setSearching(false);
      return;
    }
    const n = ++asked.current;
    setSearching(true);
    const t = setTimeout(async () => {
      const r = await weatherApi.search(text, near);
      if (n !== asked.current) return;
      setSearching(false);
      if ("error" in r) {
        setFailed(r.error);
        setHits(null);
      } else {
        setFailed(null);
        setHits(r.places);
      }
    }, 250);
    return () => clearTimeout(t);
    // near's fields, not the object, which is new each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, near?.lat, near?.lon]);

  const open = async (hit: PlaceHit) => {
    setPreview({ hit, snap: null });
    const r = await weatherApi.forecast({ place: hit.name, lat: hit.lat, lon: hit.lon });
    setPreview((p) => (p?.hit === hit ? { hit, snap: r } : p));
  };

  if (preview) {
    const { hit, snap } = preview;
    const w = weatherApi.ready(snap);
    const isSaved = saved.has(weatherPlaces.key(hit));
    return (
      <div className="wx-searching">
        <div className="wx-preview-bar">
          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setPreview(null)}>
            Cancel
          </button>
          <span className="wx-preview-title">
            <b>{hit.name}</b>
            {hit.detail && <span className="faint">{hit.detail}</span>}
          </span>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={busy || (!w && !isSaved)}
            onClick={async () => {
              if (isSaved) return onShow(hit);
              if (!w) return;
              setBusy(true);
              const added = await onAdd(hit, w);
              setBusy(false);
              // Back to the list, with the new place at the bottom of it.
              if (added) {
                setPreview(null);
                setQ("");
              }
            }}
          >
            {isSaved ? "Show" : "Add"}
          </button>
        </div>
        {w ? (
          <PlaceForecast w={w} place={{ place: hit.name, lat: hit.lat, lon: hit.lon, timezone: "auto" }} view="today" />
        ) : (
          <p className={snap ? "watch-fallback" : "faint"} role={snap ? "alert" : undefined}>
            {snap && "error" in snap ? `Couldn't load the forecast: ${snap.error}` : "Loading forecast…"}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="wx-searching">
      <div className="wx-search">
        <input
          className="input"
          type="search"
          placeholder="Search for a city, airport or address"
          aria-label="Search for a place to add"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && q) {
              e.stopPropagation();
              setQ("");
            }
            if (e.key === "Enter" && hits?.[0]) open(hits[0]);
          }}
          autoComplete="off"
          enterKeyHint="search"
        />
        {q && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setQ("")}>
            Cancel
          </button>
        )}
      </div>
      {q.trim().length >= 2 ? (
        <div className="list wx-hits" aria-live="polite">
          {failed ? (
            <p className="watch-fallback">Search failed: {failed}</p>
          ) : hits && hits.length > 0 ? (
            hits.map((h) => (
              <button key={`${h.name}|${h.detail}|${h.lat}`} type="button" className="row wx-hit" onClick={() => open(h)}>
                <span className="row-label">
                  {h.name}
                  {h.detail && <span className="cell-sub">{h.detail}</span>}
                </span>
              </button>
            ))
          ) : (
            <p className="faint wx-search-note">{searching || !hits ? "Searching…" : "No results."}</p>
          )}
        </div>
      ) : (
        children
      )}
    </div>
  );
}
