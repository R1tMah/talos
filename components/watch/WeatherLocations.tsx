"use client";

import { useState } from "react";
import { Sheet } from "@/components/FormSheet";
import { IconArrowDown, IconArrowUp, IconX } from "@/components/Icons";
import { Tag } from "@/components/ui";
import { weatherApi, type Forecast } from "@/lib/watch/weatherApi";
import { weatherPlaces } from "@/lib/watch/weatherPlaces";
import type { PlaceHit, WeatherConfig, WeatherSnap } from "@/lib/watch/types";
import { DeletePlaceSheet } from "./DeletePlaceSheet";
import { deg, sky } from "./format";
import { PlaceSearch } from "./PlaceSearch";
import { WeatherIcon } from "./WeatherIcon";
import { weatherNow } from "./weatherNow";

/**
 * A weather card's saved places, the way Apple Weather lists them: search at the top to add
 * one, a row per place with its weather now, the default marked and "Make default" on every
 * other row, × on each to delete it (after asking), and Edit to reorder. Tapping a row shows
 * that place on the card.
 *
 * The default stays the top row (it's the card's first page and what the refresh job
 * fetches), so it's changed with "Make default", not by moving rows.
 */
export function WeatherLocations({ config, snapOf, busy, failed, undo, onChange, onAdd, onOpen, onClose }: {
  config: WeatherConfig;
  snapOf: (i: number) => Forecast | undefined;
  busy: boolean;
  /** Why the last change didn't save. */
  failed: string | null;
  /** The last change, while it can still be taken back. */
  undo: { text: string; run: () => void } | null;
  /** Saves a new config; `done` says what changed, for the Undo line. */
  onChange: (next: WeatherConfig, done: string) => void;
  onAdd: (hit: PlaceHit, snap: WeatherSnap) => Promise<boolean>;
  onOpen: (i: number) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState<number | null>(null);
  const places = weatherPlaces.list(config);
  const saved = new Set(places.map(weatherPlaces.key));
  const last = places.length - 1;

  const change = (next: WeatherConfig | null, done: string) => next && onChange(next, done);

  // Asking replaces the list rather than stacking a second sheet on it; Cancel comes back.
  if (deleting != null && places[deleting]) {
    const i = deleting;
    return (
      <DeletePlaceSheet
        place={places[i].place}
        nextDefault={i === 0 ? places[1]?.place ?? null : null}
        busy={busy}
        onCancel={() => setDeleting(null)}
        onDelete={() => {
          setDeleting(null);
          change(weatherPlaces.remove(config, i), weatherPlaces.removeNote(config, i));
        }}
      />
    );
  }

  // The last place can't be deleted, so it has no ×.
  const deleteButton = (i: number) =>
    places.length > 1 && (
      <button type="button" className="icon-btn wx-x" aria-label={`Delete ${places[i].place}`} disabled={busy} onClick={() => setDeleting(i)}>
        <IconX size={16} />
      </button>
    );

  return (
    <Sheet title="Locations" onClose={onClose}>
      <PlaceSearch
        near={config}
        saved={saved}
        onAdd={onAdd}
        onShow={(hit) => onOpen(places.findIndex((p) => weatherPlaces.key(p) === weatherPlaces.key(hit)))}
      >
        <div className="wx-loc-bar">
          <span className="label">{places.length === 1 ? "1 place" : `${places.length} places`}</span>
          {/* Edit reorders the places under the default, so it needs two of them. */}
          {places.length > 2 && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditing(!editing)}>
              {editing ? "Done" : "Edit"}
            </button>
          )}
        </div>
        <div className="card list">
          {places.map((p, i) => {
            const f = snapOf(i);
            const w = weatherApi.ready(f);
            const now = w && weatherNow(w, p);
            const sub = now ? `${sky(now.code)} · H ${deg(w.today.hi)} L ${deg(w.today.lo)}` : f ? "Couldn't load the weather" : f === null ? "Loading…" : "Open to refresh";
            const name = (
              <span className="wx-loc-name">
                <b>{p.place}</b>
                <span className="cell-sub">{sub}</span>
              </span>
            );

            if (editing) {
              return (
                <div key={weatherPlaces.key(p)} className="row wx-loc">
                  {name}
                  {i === 0 ? (
                    <Tag tone="tag-accent">Default</Tag>
                  ) : (
                    <>
                      <button type="button" className="icon-btn" aria-label={`Move ${p.place} up`} disabled={busy || i === 1}
                        onClick={() => change(weatherPlaces.move(config, i, -1), `Moved ${p.place} up.`)}>
                        <IconArrowUp size={18} />
                      </button>
                      <button type="button" className="icon-btn" aria-label={`Move ${p.place} down`} disabled={busy || i === last}
                        onClick={() => change(weatherPlaces.move(config, i, 1), `Moved ${p.place} down.`)}>
                        <IconArrowDown size={18} />
                      </button>
                    </>
                  )}
                  {deleteButton(i)}
                </div>
              );
            }

            return (
              <div key={weatherPlaces.key(p)} className="row wx-loc">
                <button type="button" className="wx-loc-open" onClick={() => onOpen(i)} aria-label={`Show ${p.place}`}>
                  {name}
                  {now ? (
                    <>
                      <WeatherIcon code={now.code} size={22} />
                      <span className="wx-loc-temp num">{deg(now.temp)}</span>
                    </>
                  ) : (
                    <span className="wx-loc-temp num faint">–</span>
                  )}
                </button>
                {i === 0 ? (
                  places.length > 1 && <Tag tone="tag-accent">Default</Tag>
                ) : (
                  <button type="button" className="btn btn-sm" disabled={busy}
                    onClick={() => change(weatherPlaces.makeDefault(config, i), `${p.place} is the default now.`)}>
                    Make default
                  </button>
                )}
                {deleteButton(i)}
              </div>
            );
          })}
        </div>
        {failed && <p role="alert" className="watch-fallback">{failed}</p>}
        {undo ? (
          <div className="wx-undo" role="status">
            <span>{undo.text}</span>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={undo.run}>
              Undo
            </button>
          </div>
        ) : (
          <p className="faint wx-loc-note">
            {editing
              ? "The default stays on top. Use Make default to change it."
              : "The default is the card's first page and the one Watch keeps up to date."}
          </p>
        )}
      </PlaceSearch>
    </Sheet>
  );
}
