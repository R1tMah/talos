// The weather card's Locations list, rendered to markup (no browser): every saved place has a
// row with its weather, the default is marked, and every other row has "Make default".

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { WeatherConfig, WeatherSnap } from "@/lib/watch/types";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));

const { WeatherLocations } = await import("@/components/watch/WeatherLocations");
const { WeatherCard } = await import("@/components/watch/Weather");
const { DeletePlaceSheet } = await import("@/components/watch/DeletePlaceSheet");

const snap = (place: string, temp: number): WeatherSnap => ({
  place,
  timezone: "UTC",
  current: { temp, feels: temp, code: 0, at: "2000-01-01T00:00" },
  today: { hi: temp + 5, lo: temp - 5, code: 0, precip: null, sunrise: "2000-01-01T07:00", sunset: "2000-01-01T17:00" },
  hours: [],
  link: "",
});
const config: WeatherConfig = {
  place: "Boston", lat: 42.36, lon: -71.06, timezone: "America/New_York",
  others: [{ place: "Paris", lat: 48.85, lon: 2.35, timezone: "auto" }, { place: "Tokyo", lat: 35.68, lon: 139.69, timezone: "auto" }],
};
const rows = (html: string) => html.split('class="row wx-loc"').slice(1);

const list = (snaps: (WeatherSnap | { error: string } | null)[], c: WeatherConfig = config) =>
  renderToStaticMarkup(createElement(WeatherLocations, {
    config: c, snapOf: (i: number) => snaps[i], busy: false, failed: null, undo: null,
    onChange: () => {}, onAdd: async () => true, onOpen: () => {}, onClose: () => {},
  }));

describe("weather Locations list", () => {
  it("has a row per place with its temperature; the default marked, the others with Make default", () => {
    const r = rows(list([snap("Boston", 40), snap("Paris", 55), snap("Tokyo", 70)]));
    expect(r).toHaveLength(3);
    expect(r[0]).toContain("Boston");
    expect(r[0]).toContain("40°");
    expect(r[0]).toContain("Default");
    expect(r[0]).not.toContain("Make default");
    expect(r[1]).toContain("Paris");
    expect(r[1]).toContain("55°");
    expect(r[1]).toContain("Make default");
    expect(r[2]).toContain("Make default");
  });

  it("says Loading for a place still loading, and a quiet failure for one that failed", () => {
    const r = rows(list([snap("Boston", 40), null, { error: "offline" }]));
    expect(r[1]).toContain("Loading…");
    expect(r[2]).toContain("Couldn&#x27;t load the weather");
    expect(r[2]).toContain("Make default");
  });

  it("has the search at the top", () => {
    expect(list([null, null, null])).toMatch(/aria-label="Search for a place to add"[\s\S]*class="row wx-loc"/);
  });

  it("has an × on every row, default included, outside Edit; the only place has none", () => {
    const r = rows(list([snap("Boston", 40), snap("Paris", 55), snap("Tokyo", 70)]));
    expect(r[0]).toMatch(/<button[^>]*class="icon-btn wx-x"[^>]*aria-label="Delete Boston"/);
    expect(r[1]).toContain('aria-label="Delete Paris"');
    expect(r[2]).toContain('aria-label="Delete Tokyo"');
    const only = rows(list([snap("Boston", 40)], { ...config, others: [] }));
    expect(only).toHaveLength(1);
    expect(only[0]).not.toContain("Delete");
  });

  it("asks before deleting: Delete Paris? with Cancel and Delete, and says who becomes the default", () => {
    const ask = (nextDefault: string | null) => renderToStaticMarkup(createElement(DeletePlaceSheet, {
      place: "Paris", nextDefault, busy: false, onCancel: () => {}, onDelete: () => {},
    }));
    expect(ask(null)).toContain("Delete Paris?");
    expect(ask(null)).toMatch(/<button[^>]*>Cancel<\/button>[\s\S]*<button[^>]*>Delete<\/button>/);
    expect(ask(null)).not.toContain("default");
    expect(ask("Tokyo")).toContain("Tokyo becomes the default instead.");
  });

  const s = {
    id: "x", kind: "weather" as const, title: "Weather", config: config as unknown as Record<string, unknown>, position: 0, enabled: true,
    everyMinutes: 30, data: snap("Boston", 40), fetchedAt: new Date().toISOString(), triedAt: null, error: null, seenAt: null, createdAt: "2026-12-01T00:00:00Z",
  };

  it("has an × by each place's name on the card, but not for its only place or when it can't change", () => {
    const html = (src: typeof s, onChanged?: () => Promise<void>) => renderToStaticMarkup(createElement(WeatherCard, { s: src, onChanged }));
    const pages = html(s, async () => {}).split('class="cal-page"').slice(1);
    expect(pages).toHaveLength(3);
    expect(pages[0]).toMatch(/class="wx-place-name"><b>Boston<\/b>[\s\S]*aria-label="Delete Boston"/);
    expect(pages[2]).toContain('aria-label="Delete Tokyo"');
    expect(html(s)).not.toContain("Delete");
    const alone = { ...s, config: { ...config, others: [] } as unknown as Record<string, unknown> };
    expect(html(alone, async () => {})).not.toContain("Delete");
  });

  it("opens from the card when the page asks (the source's settings)", () => {
    const card = (open: boolean) =>
      renderToStaticMarkup(createElement(WeatherCard, { s, full: true, onChanged: async () => {}, list: { open, setOpen: () => {} } }));
    expect(card(false)).toContain('aria-label="Locations"'); // the card's button
    expect(card(false)).not.toContain('role="dialog"');
    expect(rows(card(true))).toHaveLength(3);
  });
});
