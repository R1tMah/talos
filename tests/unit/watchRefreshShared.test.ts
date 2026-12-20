// The refresh makes each distinct outside call once and writes its answer to every row that
// asked for it, each row with its own result and its own error. Calendars are never shared.
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ team: [] as string[], weather: [] as string[], calendar: [] as string[], news: [] as string[], listings: 0 }));
vi.mock("@/lib/watch/adapters", () => ({
  fetchTeam: async (c: { team: string }) => (calls.team.push(c.team), { name: `team ${c.team}` }),
  fetchWeather: async (c: { lat: number; place: string }) => (calls.weather.push(c.place), { place: c.place, current: { temp: c.lat } }),
  fetchNews: async (c: { league: string }) => {
    calls.news.push(c.league);
    if (c.league === "broken") throw new Error("espn.com returned 500");
    return { items: [], link: c.league };
  },
  fetchHeadlines: async () => ({}), fetchNewsletter: async () => ({}),
  fetchListings: async () => (calls.listings++, []),
  matchListings: () => ({ open: new Map(), matched: new Set() }),
}));
vi.mock("@/lib/google/calendar", () => ({
  fetchCalendar: async (ctx: { userId: string }) => (calls.calendar.push(ctx.userId), { owner: ctx.userId }),
}));
vi.mock("@/lib/features/featureOn", () => ({ featureOn: async () => true }));
vi.mock("@/lib/watch/withoutWatchOff", () => ({ withoutWatchOff: async (_db: unknown, ids: string[]) => ids }));
vi.mock("@/lib/access/withoutDisabled", () => ({ withoutDisabled: async (_db: unknown, ids: string[]) => ids }));

import { refreshWatch } from "@/lib/watch/refresh";
import { fetchKey } from "@/lib/watch/fetchKey";

type Row = Record<string, unknown>;
let sources: Row[] = [];
let updates: { id: unknown; patch: Row }[] = [];
const db = {
  from: (t: string) => {
    const filters: [string, unknown][] = [];
    let patch: Row | null = null;
    const q = {
      select: () => q,
      update: (p: Row) => ((patch = p), q),
      delete: () => q,
      insert: async () => ({ error: null }),
      range: () => q,
      lt: () => q,
      in: () => q,
      eq: (c: string, v: unknown) => (filters.push([c, v]), q),
      then: (ok: (v: unknown) => unknown) => {
        if (patch) updates.push({ id: filters.find(([c]) => c === "id")?.[1], patch });
        const data = t === "watch_sources" && !patch ? sources.filter((r) => filters.every(([c, v]) => r[c] === v)) : [];
        return Promise.resolve({ data, error: null }).then(ok);
      },
    };
    return q;
  },
};

const row = (id: string, user: string, kind: string, config: Row, title = id) =>
  ({ id, user_id: user, kind, title, enabled: true, config, every_minutes: 30, tried_at: null, fetched_at: null });
const written = (id: string) => updates.filter((u) => u.id === id).map((u) => u.patch);

beforeEach(() => {
  calls.team = []; calls.weather = []; calls.calendar = []; calls.news = []; calls.listings = 0;
  updates = [];
});

describe("Watch refresh: each distinct source is fetched once", () => {
  it("two users following the same team: one fetch, both rows updated", async () => {
    sources = [
      row("a", "u1", "espn_team", { sport: "basketball", league: "nba", team: "por" }),
      row("b", "u2", "espn_team", { sport: "basketball", league: "nba", team: "POR" }),
    ];
    const results = await refreshWatch(db as never);
    expect(calls.team).toHaveLength(1);
    expect(results.map((r) => [r.id, r.ok])).toEqual([["a", true], ["b", true]]);
    expect(written("a")[0].data).toEqual({ name: "team por" });
    expect(written("b")[0].data).toEqual(written("a")[0].data);
  });

  it("different teams are fetched separately, each written only to its own row", async () => {
    sources = [
      row("a", "u1", "espn_team", { sport: "basketball", league: "nba", team: "por" }),
      row("b", "u2", "espn_team", { sport: "basketball", league: "nba", team: "bos" }),
    ];
    await refreshWatch(db as never);
    expect(calls.team.sort()).toEqual(["bos", "por"]);
    expect(written("a")[0].data).toEqual({ name: "team por" });
    expect(written("b")[0].data).toEqual({ name: "team bos" });
  });

  it("the same lat/lon is one weather fetch, and each row keeps its own place name", async () => {
    sources = [
      row("a", "u1", "weather", { place: "Allston", lat: 42.35, lon: -71.13, timezone: "auto" }),
      row("b", "u2", "weather", { place: "Home", lat: 42.35, lon: -71.13, timezone: "auto" }),
    ];
    await refreshWatch(db as never);
    expect(calls.weather).toHaveLength(1);
    expect((written("a")[0].data as Row).place).toBe("Allston");
    expect((written("b")[0].data as Row).place).toBe("Home");
  });

  it("calendars are never shared, even with the same settings", async () => {
    const config = { calendars: [{ id: "primary", name: "Me" }], timezone: "UTC", days: 7 };
    sources = [row("a", "u1", "calendar", config), row("b", "u2", "calendar", config)];
    await refreshWatch(db as never);
    expect(calls.calendar.sort()).toEqual(["u1", "u2"]);
    expect(written("a")[0].data).toEqual({ owner: "u1" });
    expect(written("b")[0].data).toEqual({ owner: "u2" });
  });

  it("every jobs source shares one download of the list", async () => {
    sources = [
      row("a", "u1", "jobs", { categories: ["Software"], locations: [], exclude: [] }),
      row("b", "u2", "jobs", { categories: ["Quant"], locations: [], exclude: [] }),
    ];
    await refreshWatch(db as never);
    expect(calls.listings).toBe(1);
    expect(written("a")[0].error).toBeNull();
    expect(written("b")[0].error).toBeNull();
  });

  it("a failed fetch is each of its rows' own error, and doesn't touch other keys' rows", async () => {
    sources = [
      row("a", "u1", "espn_news", { sport: "x", league: "broken", limit: 15 }),
      row("b", "u2", "espn_news", { sport: "x", league: "broken", limit: 15 }),
      row("c", "u3", "espn_news", { sport: "football", league: "nfl", limit: 15 }),
    ];
    const results = await refreshWatch(db as never);
    expect(calls.news.sort()).toEqual(["broken", "nfl"]);
    expect(results.map((r) => [r.id, r.ok])).toEqual([["a", false], ["b", false], ["c", true]]);
    expect(written("a")[0]).toMatchObject({ error: "espn.com returned 500" });
    expect(written("b")[0]).toMatchObject({ error: "espn.com returned 500" });
    expect(written("c")[0]).toMatchObject({ error: null, data: { items: [], link: "nfl" } });
  });
});

describe("Watch refresh: the fetch key", () => {
  it("leaves out what only changes how a row shows it", () => {
    expect(fetchKey("weather", { place: "A", lat: 1, lon: 2, timezone: "auto" })).toBe(fetchKey("weather", { place: "B", lat: 1, lon: 2, timezone: "auto" }));
    expect(fetchKey("headlines", { hn: true, feeds: ["x", "y"], limit: 15 })).toBe(fetchKey("headlines", { hn: true, feeds: ["y", "x"], limit: 15 }));
  });

  it("keeps what changes the call", () => {
    expect(fetchKey("weather", { lat: 1, lon: 2, timezone: "auto" })).not.toBe(fetchKey("weather", { lat: 1, lon: 3, timezone: "auto" }));
    expect(fetchKey("espn_team", { sport: "basketball", league: "nba", team: "por", players: ["A"] }))
      .not.toBe(fetchKey("espn_team", { sport: "basketball", league: "nba", team: "por" }));
    expect(fetchKey("newsletter", { url: "https://a", markets: true })).not.toBe(fetchKey("newsletter", { url: "https://b", markets: true }));
    expect(fetchKey("espn_news", { sport: "football", league: "nfl", limit: 15 })).not.toBe(fetchKey("headlines", { sport: "football", league: "nfl", limit: 15 }));
  });

  it("is null for a calendar", () => {
    expect(fetchKey("calendar", { calendars: [], timezone: "UTC", days: 7 })).toBeNull();
  });
});

// Exercise shared refresh behavior with beta Watch explicitly enabled.
vi.mock("@/lib/flags", () => ({ FLAGS: { betaWatch: true } }));
