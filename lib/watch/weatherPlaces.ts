// A weather source's places as one list, default first, and the changes the Locations
// list makes to it. The default lives in the config's own place/lat/lon/timezone, because
// that's what the refresh job fetches and the Watch card shows first; the rest are `others`.
// Every change returns a whole new config, so one save (and one Undo) covers it.

import type { WeatherConfig, WeatherPlace } from "./types";

/** Same spot to three decimals (about 100 m): how a place is told apart from the others. */
const key = (p: { lat: number; lon: number }) => `${(+p.lat).toFixed(3)},${(+p.lon).toFixed(3)}`;

const list = (c: WeatherConfig): WeatherPlace[] => [
  { place: c.place, lat: c.lat, lon: c.lon, timezone: c.timezone },
  ...(c.others ?? []),
];

/** The list back into a config: its first place becomes the default. Other settings are kept. */
const toConfig = (c: WeatherConfig, places: WeatherPlace[]): WeatherConfig => {
  const [first, ...rest] = places;
  return { ...c, place: first.place, lat: first.lat, lon: first.lon, timezone: first.timezone, others: rest };
};

export const weatherPlaces = {
  key,
  list,

  /** Adds a place at the end; null when it's already saved. */
  add(c: WeatherConfig, p: WeatherPlace): WeatherConfig | null {
    const places = list(c);
    return places.some((q) => key(q) === key(p)) ? null : toConfig(c, [...places, p]);
  },

  /** Makes place i the default. The old default takes its spot, so nothing else moves. */
  makeDefault(c: WeatherConfig, i: number): WeatherConfig | null {
    const places = list(c);
    if (i <= 0 || i >= places.length) return null;
    [places[0], places[i]] = [places[i], places[0]];
    return toConfig(c, places);
  },

  /**
   * Moves place i up (-1) or down (+1) among the others. The default stays on top: moving
   * isn't a second, hidden way to change it.
   */
  move(c: WeatherConfig, i: number, by: -1 | 1): WeatherConfig | null {
    const places = list(c);
    const j = i + by;
    if (i < 1 || j < 1 || i >= places.length || j >= places.length) return null;
    [places[i], places[j]] = [places[j], places[i]];
    return toConfig(c, places);
  },

  /** Deletes place i. Deleting the default makes the next place the default; the last place can't go. */
  remove(c: WeatherConfig, i: number): WeatherConfig | null {
    const places = list(c);
    if (places.length < 2 || i < 0 || i >= places.length) return null;
    return toConfig(c, places.filter((_, j) => j !== i));
  },

  /** What deleting place i does, in words: for the confirm question and the Undo line. */
  removeNote(c: WeatherConfig, i: number): string {
    const places = list(c);
    return i === 0 && places[1] ? `Deleted ${places[0].place}. ${places[1].place} is the default now.` : `Deleted ${places[i]?.place}.`;
  },

  /** Whether two configs have a different default, so the stored snapshot needs fetching again. */
  defaultChanged: (a: WeatherConfig, b: WeatherConfig) => key(a) !== key(b),
};
