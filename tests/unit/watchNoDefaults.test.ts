// A new source starts blank: nothing of the owner's (Boston, Green-B, the NBA, NFL, Morning
// Brew, "Software", New York) carries into anyone's add form, and each form refuses to save
// until what its kind needs is filled in.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));

import { calendarProblem } from "@/components/watch/calendarProblem";
import { newSource } from "@/components/watch/newSource";
import { DEFAULTS, SourceForm } from "@/components/watch/SourceForm";
import { sourceProblem } from "@/components/watch/sourceProblem";
import { teamProblem } from "@/components/watch/teamProblem";
import { userTimezone } from "@/lib/watch/userTimezone";
import type { WatchKind } from "@/lib/watch/types";

const config = (kind: WatchKind) => DEFAULTS[kind]!.config as Record<string, unknown>;

describe("Watch: a new source's defaults", () => {
  it("carry no place, route, league, team, URL, roles or New York", () => {
    const all = JSON.stringify(DEFAULTS);
    for (const owners of ["New_York", "Boston", "Green-B", "nba", "nfl", "basketball", "football", "morningbrew", "Morning Brew", "Software"]) {
      expect(all).not.toContain(owners);
    }
    expect(config("weather")).not.toHaveProperty("lat");
    expect(config("weather").place).toBe("");
    expect(config("transit")).toMatchObject({ route: "", show_alerts_for: "", timezone: "" });
    expect(config("espn_team")).toMatchObject({ league: "", sport: "", team: "" });
    expect(config("espn_news")).toMatchObject({ league: "", sport: "" });
    expect(config("newsletter").url).toBe("");
    expect(config("jobs").categories).toEqual([]);
    expect(config("calendar").timezone).toBe("");
  });

  it("start in the user's timezone; weather in the picked place's own", () => {
    expect(newSource("calendar", "America/Los_Angeles")!.config.timezone).toBe("America/Los_Angeles");
    expect(newSource("transit", "Europe/London")!.config.timezone).toBe("Europe/London");
    expect(newSource("weather", "Europe/London")!.config.timezone).toBe("auto");
    expect(newSource("jobs", "Europe/London")!.config).not.toHaveProperty("timezone");
  });

  it("the user's timezone is the device's, else Settings'", () => {
    expect(userTimezone("America/New_York", "Asia/Tokyo")).toBe("Asia/Tokyo");
    expect(userTimezone("Europe/Paris", "")).toBe("Europe/Paris");
    expect(userTimezone(null, "")).toBe("UTC");
    expect(userTimezone(null)).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
  });
});

// The values FormSheet starts from for a blank source, as SourceForm lays them out.
const blank = (kind: WatchKind): Record<string, unknown> => {
  const d = DEFAULTS[kind]!;
  const c = config(kind);
  const base = { title: d.title, every: d.every, enabled: true };
  switch (kind) {
    case "espn_news": return { ...base, league: c.league, limit: c.limit };
    case "headlines": return { ...base, hn: c.hn, feeds: (c.feeds as string[]).join("\n"), limit: c.limit };
    case "jobs": return { ...base, categories: (c.categories as string[]).join(", "), locations: "", exclude: "" };
    case "newsletter": return { ...base, url: c.url, markets: c.markets };
    case "weather": return { ...base, place: c.place, lat: c.lat ?? "", lon: c.lon ?? "" };
    case "transit": {
      const b = c.before_switch as Record<string, string>, a = c.after_switch as Record<string, string>;
      return { ...base, route: c.route, switch_at: c.switch_at, shown: c.departures_shown, walk: 0,
        b_label: b.label, b_board: b.board_stop, b_dest: b.destination, a_label: a.label, a_board: a.board_stop, a_dest: a.destination };
    }
    default: return base;
  }
};

describe("Watch: each add form refuses to save until it's filled", () => {
  const cases: [WatchKind, string, Record<string, unknown>][] = [
    ["espn_news", "Pick a league.", { league: "nhl" }],
    ["headlines", "Turn on Hacker News or add a feed.", { hn: true }],
    ["jobs", "Add at least one role.", { categories: "Quant" }],
    ["newsletter", "Add the newsletter's latest-issue page.", { url: "https://example.com/issues/latest" }],
    ["weather", "Pick a place.", { place: "Denver", lat: 39.74, lon: -104.99 }],
    ["transit", "Route is required.", { route: "Red", b_board: "Alewife", b_dest: "Park Street", a_board: "Park Street", a_dest: "Alewife" }],
  ];
  for (const [kind, missing, filled] of cases) {
    it(`${kind}: says what's missing, then saves`, () => {
      expect(sourceProblem(kind, blank(kind))).toBe(missing);
      expect(sourceProblem(kind, { ...blank(kind), ...filled })).toBeNull();
    });
  }

  it("transit with a route still needs both directions' stops", () => {
    expect(sourceProblem("transit", { ...blank("transit"), route: "Red" })).toBe("Each direction needs a stop and a destination.");
  });

  it("team: a league, then a team code", () => {
    const d = newSource("espn_team", "UTC")!;
    const v = { title: d.title, league: d.config.league as string, team: d.config.team as string, every: String(d.everyMinutes) };
    expect(teamProblem(v)).toBe("Pick a league.");
    expect(teamProblem({ ...v, league: "nhl" })).toBe("Team is ESPN's short code, like por.");
    expect(teamProblem({ ...v, league: "nhl", team: "bos" })).toBeNull();
  });

  it("calendar: at least one calendar", () => {
    const d = newSource("calendar", "UTC")!;
    expect(calendarProblem(d.title, d.config.calendars as unknown[])).toBe("Pick at least one calendar.");
    expect(calendarProblem(d.title, [{ id: "primary", name: "Me" }])).toBeNull();
  });
});

describe("Watch: the add forms render blank", () => {
  const render = (kind: WatchKind) =>
    renderToStaticMarkup(createElement(SourceForm, { source: newSource(kind, "UTC")!, onSubmit: () => {}, onClose: () => {} }));

  it("sports headlines shows no league picked", () => {
    expect(render("espn_news")).toMatch(/<option value="" disabled="" selected="">Pick a league<\/option>/);
  });

  it("a team shows no league picked and no team", () => {
    const html = render("espn_team");
    expect(html).toMatch(/<option value="" disabled="" selected="">Pick a league<\/option>/);
    expect(html).not.toMatch(/value="por"/);
  });

  it("weather starts from a place search, with no place typed in", () => {
    const html = render("weather");
    expect(html).toContain("Search for a city");
    expect(html).not.toMatch(/Latitude/);
  });
});
