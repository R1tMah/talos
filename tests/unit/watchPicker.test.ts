// The beta's Watch + picker: which kinds each user can add, the Team picker's ESPN team list,
// and the newsletter presets.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));

import { KIND_LABELS, SourceForm } from "@/components/watch/SourceForm";
import { newSource } from "@/components/watch/newSource";
import { sourceProblem } from "@/components/watch/sourceProblem";
import { teamProblem } from "@/components/watch/teamProblem";
import { WATCH_KINDS } from "@/lib/about";
import { addableKinds } from "@/lib/watch/addableKinds";
import { filterTeams } from "@/lib/watch/filterTeams";
import { NEWSLETTER_PRESETS } from "@/lib/watch/newsletterPresets";
import { teamList } from "@/lib/watch/teamList";
import { fallbackLink } from "@/lib/watch/types";

describe("Watch: which kinds a user can add", () => {
  it("a beta user: no calendar, the MBTA last", () => {
    expect(addableKinds({ owner: false, applicationsArchived: false })).toEqual(
      ["espn_team", "espn_news", "headlines", "jobs", "weather", "newsletter", "transit"],
    );
  });

  it("the owner also gets Google Calendar", () => {
    expect(addableKinds({ owner: true, applicationsArchived: false })).toEqual(
      ["espn_team", "espn_news", "headlines", "jobs", "weather", "newsletter", "calendar", "transit"],
    );
  });

  it("no job postings while Applications is archived", () => {
    expect(addableKinds({ owner: false, applicationsArchived: true })).not.toContain("jobs");
    expect(addableKinds({ owner: true, applicationsArchived: true })).not.toContain("jobs");
  });

  it("the train is named Boston MBTA everywhere", () => {
    expect(KIND_LABELS.transit).toBe("Boston MBTA");
    expect(WATCH_KINDS.transit.label).toBe("Boston MBTA");
  });
});

const espn = (teams: { id: string; abbreviation: string; displayName: string; isActive?: boolean }[]) =>
  ({ sports: [{ leagues: [{ teams: teams.map((team) => ({ team })) }] }] });

describe("Watch: the Team picker's list", () => {
  it("lists ESPN's teams by name, coded by lowercase abbreviation", () => {
    expect(teamList(espn([
      { id: "22", abbreviation: "POR", displayName: "Portland Trail Blazers" },
      { id: "2", abbreviation: "BOS", displayName: "Boston Celtics" },
    ]))).toEqual([{ code: "bos", name: "Boston Celtics" }, { code: "por", name: "Portland Trail Blazers" }]);
  });

  it("uses ESPN's id where two teams share an abbreviation, and leaves out inactive ones", () => {
    expect(teamList(espn([
      { id: "194", abbreviation: "OSU", displayName: "Ohio State Buckeyes" },
      { id: "197", abbreviation: "OSU", displayName: "Oklahoma State Cowboys" },
      { id: "9", abbreviation: "OLD", displayName: "Old Team", isActive: false },
    ]))).toEqual([{ code: "194", name: "Ohio State Buckeyes" }, { code: "197", name: "Oklahoma State Cowboys" }]);
  });

  it("an empty or odd answer is no teams, not a crash", () => {
    expect(teamList({})).toEqual([]);
  });

  it("search matches every word, in any order", () => {
    const teams = [{ code: "por", name: "Portland Trail Blazers" }, { code: "bos", name: "Boston Celtics" }];
    expect(filterTeams(teams, "blazers")).toEqual([teams[0]]);
    expect(filterTeams(teams, "trail portland")).toEqual([teams[0]]);
    expect(filterTeams(teams, "")).toEqual(teams);
    expect(filterTeams(teams, "lakers")).toEqual([]);
  });

  it("needs a picked team, and links an id-coded one to ESPN by id", () => {
    expect(teamProblem({ title: "Team", league: "nba", team: "", every: "30" })).toBe("Pick a team.");
    expect(teamProblem({ title: "Team", league: "college-football", team: "194", every: "30" })).toBeNull();
    expect(fallbackLink("espn_team", { league: "college-football", team: "194" })).toBe("https://www.espn.com/college-football/team/_/id/194");
    expect(fallbackLink("espn_team", { league: "nba", team: "por" })).toBe("https://www.espn.com/nba/team/_/name/por");
  });
});

describe("Watch: newsletter presets", () => {
  const blank = { title: "Newsletter", every: 60, markets: true };

  it("offers Morning Brew and Tech Brew, each with its latest-issue page", () => {
    expect(NEWSLETTER_PRESETS.map((p) => [p.name, p.url])).toEqual([
      ["Morning Brew", "https://www.morningbrew.com/issues/latest"],
      ["Tech Brew", "https://www.techbrew.com/issues/latest"],
    ]);
  });

  it("won't save without one picked; a preset, or an older source's own page, saves", () => {
    expect(sourceProblem("newsletter", { ...blank, edition: "" })).toBe("Pick a newsletter.");
    expect(sourceProblem("newsletter", { ...blank, edition: "Some newsletter" })).toBe("Pick a newsletter.");
    expect(sourceProblem("newsletter", { ...blank, edition: "Tech Brew" })).toBeNull();
    expect(sourceProblem("newsletter", { ...blank, edition: "https://example.com/issues/latest" })).toBeNull();
  });

  const render = (source: Parameters<typeof SourceForm>[0]["source"]) =>
    renderToStaticMarkup(createElement(SourceForm, { source, onSubmit: () => {}, onClose: () => {} }));

  it("the add form shows the presets, none picked, and no URL box", () => {
    const html = render(newSource("newsletter", "UTC")!);
    expect(html).toMatch(/<option value="" disabled="" selected="">Pick a newsletter<\/option><option>Morning Brew<\/option><option>Tech Brew<\/option>/);
    expect(html).not.toContain("https://");
  });

  it("an existing source with its own page keeps it as its choice", () => {
    const html = render({ kind: "newsletter", id: "x", title: "Mine", enabled: true, everyMinutes: 60, config: { url: "https://example.com/issues/latest", markets: true } });
    expect(html).toContain('<option selected="">https://example.com/issues/latest</option>');
  });
});
