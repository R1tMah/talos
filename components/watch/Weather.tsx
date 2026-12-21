"use client";

import { useEffect, useId, useRef, useState } from "react";
import { FLAGS } from "@/lib/flags";
import { IconList, IconX } from "@/components/Icons";
import { Tag } from "@/components/ui";
import { showToast } from "@/lib/undo";
import { watchApi, type WatchSource } from "@/lib/watch/data";
import { weatherApi, type Forecast } from "@/lib/watch/weatherApi";
import { weatherPlaces } from "@/lib/watch/weatherPlaces";
import type { PlaceHit, WeatherConfig, WeatherPlace, WeatherSnap } from "@/lib/watch/types";
import { WatchTabs } from "./WatchTabs";
import { DeletePlaceSheet } from "./DeletePlaceSheet";
import { PlaceForecast } from "./PlaceForecast";
import { CardHead, Fallback } from "./Views";
import { WeatherLocations } from "./WeatherLocations";

/**
 * The weather card, on Watch and on its own page. It holds several places, the way Apple
 * Weather does: swipe between them (the default first, from the stored snapshot; the others
 * fetched live), × by a place's name to delete it (after asking), or open Locations to see
 * them all, add one, make one the default, reorder or delete.
 *
 * `onChanged` reloads the source after its places change; without it the card can't change
 * them. `list` lets the page open Locations from the source's settings.
 */
export function WeatherCard({ s, full, onChanged, list }: {
  s: WatchSource;
  full?: boolean;
  onChanged?: () => Promise<void>;
  list?: { open: boolean; setOpen: (open: boolean) => void };
}) {
  const config = s.config as unknown as WeatherConfig;
  const places = weatherPlaces.list(config);
  const home = places[0];
  const stored = s.data as WeatherSnap | null;
  // The stored snapshot is the default's only once the refresh after a change has run.
  const storedIsHome = !!stored && stored.place === home.place;

  const [forecasts, setForecasts] = useState<Record<string, Forecast>>({});
  const [index, setIndex] = useState(0);
  const [view, setView] = useState<"today" | "week">("today");
  const [ownListOpen, setOwnListOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ text: string; run: () => void } | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null); // the place whose × was tapped
  const pages = useRef<HTMLDivElement>(null);
  const want = useRef<number | null>(null); // a page to swipe to once it's rendered

  const listOpen = list ? list.open : ownListOpen;
  const setListOpen = (open: boolean) => {
    if (!open) setUndo(null);
    if (list) list.setOpen(open);
    else setOwnListOpen(open);
  };

  // Live forecasts for every place the stored snapshot isn't for.
  const liveKey = places.filter((_, i) => i > 0 || !storedIsHome).map(weatherPlaces.key).join("|");
  const loadForecast = (p: WeatherPlace) => {
    const k = weatherPlaces.key(p);
    setForecasts((f) => ({ ...f, [k]: null }));
    weatherApi.forecast(p).then((r) => setForecasts((f) => ({ ...f, [k]: r })));
  };
  useEffect(() => {
    if (!FLAGS.watchPolling) return;
    places.forEach((p, i) => {
      if ((i === 0 && storedIsHome) || weatherPlaces.key(p) in forecasts) return;
      loadForecast(p);
    });
    // liveKey stands in for `places`, a new array each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveKey]);

  const snapAt = (i: number): Forecast | undefined =>
    i === 0 && storedIsHome ? stored : forecasts[weatherPlaces.key(places[i])];

  const viewsId = useId();
  const placesId = useId();
  const viewIndex = view === "today" ? 0 : 1;
  const go = (i: number, smooth = true) =>
    pages.current?.scrollTo({ left: i * pages.current.clientWidth, behavior: smooth ? "smooth" : "auto" });

  // Opening a place from Locations: swipe to it once the sheet has closed and the pages are back.
  useEffect(() => {
    if (listOpen || want.current == null) return;
    const i = want.current;
    want.current = null;
    requestAnimationFrame(() => go(i, false));
  }, [listOpen]);

  /** Saves new places, refetching the snapshot when the default changed; `done` offers an Undo. */
  const save = async (next: WeatherConfig, done?: string): Promise<boolean> => {
    const prev = config;
    setBusy(true);
    setNotice(null);
    setUndo(null);
    const ok = await watchApi.save(s.id, { title: s.title, config: { ...next }, enabled: s.enabled, everyMinutes: s.everyMinutes });
    if (!ok) setNotice("Failed to save.");
    else {
      if (weatherPlaces.defaultChanged(prev, next)) {
        // The old default's snapshot is still good, as that place's forecast.
        if (storedIsHome) setForecasts((f) => ({ ...f, [weatherPlaces.key(prev)]: f[weatherPlaces.key(prev)] ?? stored }));
        await watchApi.refresh(s.id);
      }
      await onChanged?.();
      go(0, false);
      if (done) {
        const run = () => void save(prev);
        // In Locations the Undo line is in the list, since the app's toast sits under the sheet.
        if (listOpen) setUndo({ text: done, run });
        else showToast({ text: done, action: { label: "Undo", run } });
      }
    }
    setBusy(false);
    return ok;
  };

  const add = async (hit: PlaceHit, snap: WeatherSnap) => {
    const p: WeatherPlace = { place: hit.name, lat: hit.lat, lon: hit.lon, timezone: snap.timezone ?? "auto" };
    const next = weatherPlaces.add(config, p);
    if (!next || !(await save(next, `Added ${p.place}.`))) return false;
    setForecasts((f) => ({ ...f, [weatherPlaces.key(p)]: snap }));
    return true;
  };

  const open = (i: number) => {
    want.current = Math.max(0, i);
    setListOpen(false);
  };

  const shown = weatherApi.ready(snapAt(Math.min(index, places.length - 1)));
  const hasWeek = !full && !!shown?.days?.length;
  const canEdit = !!onChanged;

  return (
    <section className="card watch-card">
      <CardHead
        s={s}
        full={full}
        right={
          <div className="cal-head-right">
            {hasWeek && (
              <WatchTabs id={viewsId} label="Weather view" labels={["Today", "Week"]} current={viewIndex}
                onSelect={(i) => setView(i === 0 ? "today" : "week")} />
            )}
            {canEdit && (
              <button type="button" className="icon-btn" aria-label="Locations" onClick={() => setListOpen(true)}>
                <IconList />
              </button>
            )}
          </div>
        }
      />
      {notice && <p role="alert" className="watch-fallback">{notice}</p>}

      {/* Swipes here move between places instead of switching app tabs. */}
      <div
        ref={pages}
        className="cal-pages"
        data-no-swipe
        onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
      >
        {places.map((p, i) => {
          const f = snapAt(i);
          const w = weatherApi.ready(f);
          return (
            <div key={weatherPlaces.key(p)} className="cal-page" inert={i !== index}
              role={places.length > 1 ? "tabpanel" : undefined}
              id={places.length > 1 ? `${placesId}-panel-${i}` : undefined}
              aria-labelledby={places.length > 1 ? `${placesId}-tab-${i}` : undefined}
              tabIndex={places.length > 1 && i === index ? 0 : undefined}>
              <div className="wx-place-name">
                <b>{p.place}</b>
                {i === 0 && places.length > 1 && <Tag tone="tag-accent">Default</Tag>}
                {canEdit && places.length > 1 && (
                  <button type="button" className="icon-btn wx-x" aria-label={`Delete ${p.place}`} disabled={busy} onClick={() => setDeleting(i)}>
                    <IconX size={16} />
                  </button>
                )}
              </div>
              {i === 0 && <Fallback s={s} />}
              {!FLAGS.watchPolling && (i > 0 || !storedIsHome) && f !== null && (
                <button type="button" className="btn btn-sm" onClick={() => loadForecast(p)}>Refresh forecast</button>
              )}
              <div role={hasWeek && i === index ? "tabpanel" : undefined}
                id={hasWeek && i === index ? `${viewsId}-panel-${viewIndex}` : undefined}
                aria-labelledby={hasWeek && i === index ? `${viewsId}-tab-${viewIndex}` : undefined}
                tabIndex={hasWeek && i === index ? 0 : undefined}>
                {hasWeek && i === index && <div hidden id={`${viewsId}-panel-${1 - viewIndex}`} role="tabpanel"
                  aria-labelledby={`${viewsId}-tab-${1 - viewIndex}`} />}
                {w ? (
                  <PlaceForecast w={w} place={p} full={full} view={view} />
                ) : f && "error" in f ? (
                  <p className="watch-fallback">Couldn&rsquo;t load the forecast: {f.error}</p>
                ) : f === null ? (
                  <p className="faint">Loading forecast…</p>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
      {places.length > 1 && (
        <WatchTabs id={placesId} label="Places" labels={places.map((p) => p.place)} current={index} dots
          onSelect={(i, keyboard) => {
            go(i, !keyboard);
            if (keyboard) setIndex(i);
          }} />
      )}

      {deleting != null && places[deleting] && (
        <DeletePlaceSheet
          place={places[deleting].place}
          nextDefault={deleting === 0 ? places[1]?.place ?? null : null}
          busy={busy}
          onCancel={() => setDeleting(null)}
          onDelete={() => {
            const i = deleting;
            setDeleting(null);
            const next = weatherPlaces.remove(config, i);
            if (next) void save(next, weatherPlaces.removeNote(config, i));
          }}
        />
      )}
      {listOpen && canEdit && (
        <WeatherLocations
          config={config}
          snapOf={snapAt}
          busy={busy}
          failed={notice}
          undo={undo}
          onChange={(next, done) => void save(next, done)}
          onAdd={add}
          onOpen={open}
          onClose={() => setListOpen(false)}
        />
      )}
    </section>
  );
}
