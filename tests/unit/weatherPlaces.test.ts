import { describe, expect, it } from "vitest";
import { weatherPlaces as wp } from "@/lib/watch/weatherPlaces";
import type { WeatherConfig, WeatherPlace } from "@/lib/watch/types";

const at = (place: string, lat: number): WeatherPlace => ({ place, lat, lon: -71, timezone: "auto" });
const boston = { ...at("Boston", 42.36), timezone: "America/New_York" };
const nyc = at("NYC", 40.71);
const paris = at("Paris", 48.85);
const tokyo = at("Tokyo", 35.68);
// Settings the list doesn't touch ride along (a future field, say).
const config = { ...boston, others: [nyc, paris, tokyo], units: "F" } as WeatherConfig;
const names = (c: WeatherConfig | null) => c && wp.list(c).map((p) => p.place);

describe("weather places", () => {
  it("lists the default first, then the others in order", () => {
    expect(names(config)).toEqual(["Boston", "NYC", "Paris", "Tokyo"]);
    expect(names({ ...boston })).toEqual(["Boston"]);
  });

  it("making a place the default swaps it with the old default, and writes it where the refresh job reads", () => {
    const c = wp.makeDefault(config, 2)!;
    expect(names(c)).toEqual(["Paris", "NYC", "Boston", "Tokyo"]);
    expect(c).toMatchObject({ place: "Paris", lat: 48.85, lon: -71, timezone: "auto", units: "F" });
    expect(c.others?.[1]).toEqual(boston); // the old default keeps its own timezone
    expect(wp.defaultChanged(config, c)).toBe(true);
    expect(wp.defaultChanged(config, { ...config, lat: 42.5 })).toBe(true);
    expect(wp.defaultChanged(config, { ...config, place: "Home" })).toBe(false);
    expect(wp.makeDefault(config, 0)).toBeNull();
    expect(wp.makeDefault(config, 4)).toBeNull();
  });

  it("moves a place among the others, never above or into the default", () => {
    expect(names(wp.move(config, 1, 1))).toEqual(["Boston", "Paris", "NYC", "Tokyo"]);
    expect(names(wp.move(config, 3, -1))).toEqual(["Boston", "NYC", "Tokyo", "Paris"]);
    expect(wp.move(config, 1, -1)).toBeNull();
    expect(wp.move(config, 0, 1)).toBeNull();
    expect(wp.move(config, 3, 1)).toBeNull();
    expect(wp.defaultChanged(config, wp.move(config, 1, 1)!)).toBe(false);
  });

  it("deleting the default makes the next place the default; the last place can't be deleted", () => {
    const c = wp.remove(config, 0)!;
    expect(names(c)).toEqual(["NYC", "Paris", "Tokyo"]);
    expect(c).toMatchObject({ place: "NYC", lat: 40.71 });
    expect(names(wp.remove(config, 2))).toEqual(["Boston", "NYC", "Tokyo"]);
    expect(wp.remove({ ...boston }, 0)).toBeNull();
    expect(wp.remove({ ...boston, others: [] }, 0)).toBeNull();
    expect(wp.removeNote(config, 0)).toBe("Deleted Boston. NYC is the default now.");
    expect(wp.removeNote(config, 2)).toBe("Deleted Paris.");
  });

  it("adds a new place at the end, but not one already saved (within about 100 m)", () => {
    expect(names(wp.add(config, at("Rome", 41.9)))).toEqual(["Boston", "NYC", "Paris", "Tokyo", "Rome"]);
    expect(wp.add(config, { ...at("Paris again", 48.8501) })).toBeNull();
    expect(wp.add(config, { ...boston, place: "Home" })).toBeNull();
  });
});
