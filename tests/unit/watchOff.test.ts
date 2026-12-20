// 7B-05: turning Watch off keeps what the user added, and the scheduled refresh skips them
// (their own Refresh button still works). The switch never writes watch_sources: the migration's
// own check, scripts/check-watch-off.mjs, proves that in SQL.

import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ weather: [] as string[] }));
vi.mock("@/lib/watch/adapters", () => ({
  fetchWeather: async (c: { place: string }) => (calls.weather.push(c.place), { place: c.place }),
  fetchTeam: async () => ({}), fetchNews: async () => ({}), fetchHeadlines: async () => ({}), fetchNewsletter: async () => ({}),
  fetchListings: async () => [], matchListings: () => ({ open: new Map(), matched: new Set() }),
}));
vi.mock("@/lib/google/calendar", () => ({ fetchCalendar: async () => ({}) }));
vi.mock("@/lib/features/featureOn", () => ({ featureOn: async () => true }));
vi.mock("@/lib/access/withoutDisabled", () => ({ withoutDisabled: async (_db: unknown, ids: string[]) => ids }));
vi.mock("@/lib/flags", () => ({ FLAGS: { betaWatch: true } }));

import { refreshWatch } from "@/lib/watch/refresh";
import { withoutWatchOff } from "@/lib/watch/withoutWatchOff";

type Row = Record<string, unknown>;
let sources: Row[] = [];
let settings: Row[] = [];
let settingsError: { message: string } | null = null;
let writes: { table: string; patch: Row }[] = [];

// Filters as PostgREST applies them: eq, in, and `not(col, "is", null)`.
const db = {
  from: (table: string) => {
    const keep: ((r: Row) => boolean)[] = [];
    let patch: Row | null = null;
    const q = {
      select: () => q,
      update: (p: Row) => ((patch = p), q),
      delete: () => q,
      insert: async () => ({ error: null }),
      range: () => q, lt: () => q,
      eq: (c: string, v: unknown) => (keep.push((r) => r[c] === v), q),
      in: (c: string, vs: unknown[]) => (keep.push((r) => vs.includes(r[c])), q),
      not: (c: string, _op: "is", v: null) => (keep.push((r) => r[c] != v), q),
      then: (ok: (v: unknown) => unknown) => {
        if (patch) writes.push({ table, patch });
        const rows = table === "watch_sources" ? sources : table === "settings" ? settings : [];
        const error = table === "settings" ? settingsError : null;
        return Promise.resolve({ data: patch || error ? null : rows.filter((r) => keep.every((k) => k(r))), error }).then(ok);
      },
    };
    return q;
  },
};

const weather = (id: string, user: string) =>
  ({ id, user_id: user, kind: "weather", title: id, enabled: true, config: { place: id, lat: 1, lon: 1 }, every_minutes: 30, tried_at: null, fetched_at: null });

beforeEach(() => {
  calls.weather = [];
  writes = [];
  settingsError = null;
  sources = [weather("on-home", "u-on"), weather("off-home", "u-off")];
  settings = [{ user_id: "u-on", watch_off_at: null }, { user_id: "u-off", watch_off_at: "2026-12-19T00:00:00Z" }];
});

describe("Watch off", () => {
  it("the scheduled refresh skips a user who turned Watch off, and writes nothing to their sources", async () => {
    const results = await refreshWatch(db as never);
    expect(results.map((r) => r.id)).toEqual(["on-home"]);
    expect(calls.weather).toEqual(["on-home"]);
    expect(writes.every((w) => w.table === "watch_sources")).toBe(true);
    expect(sources.find((s) => s.id === "off-home")).toEqual(weather("off-home", "u-off"));
  });

  it("their own Refresh still works with Watch off", async () => {
    const results = await refreshWatch(db as never, { ids: ["off-home"], userId: "u-off", force: true });
    expect(results.map((r) => r.id)).toEqual(["off-home"]);
  });

  it("refreshes them again once Watch is back on", async () => {
    settings[1].watch_off_at = null;
    expect((await refreshWatch(db as never)).map((r) => r.id).sort()).toEqual(["off-home", "on-home"]);
  });

  it("refreshes no one when it can't tell who turned Watch off", async () => {
    settingsError = { message: "boom" };
    await expect(withoutWatchOff(db as never, ["u-on"])).rejects.toThrow(/turned Watch off/);
    await expect(refreshWatch(db as never)).rejects.toThrow(/turned Watch off/);
    expect(calls.weather).toEqual([]);
  });
});
