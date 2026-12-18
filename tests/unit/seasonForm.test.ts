// "Define your season.": the form starts empty with the user's own words to come, keeps what's
// typed through a trip Back (the flow holds the draft), and saves the intentions as typed.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: {}, rpc: () => new Promise(() => {}) }) }));

import { SeasonIntro } from "@/components/onboarding/SeasonIntro";
import { SeasonStep } from "@/components/onboarding/SeasonStep";
import { logicalToday } from "@/lib/date";
import { draftSeason } from "@/lib/onboarding/draftSeason";
import { emptySeasonDraft } from "@/lib/onboarding/emptySeasonDraft";
import type { SeasonDraft } from "@/lib/onboarding/SeasonDraft";
import type { Season } from "@/lib/seasonsData";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const field = (html: string, label: string) => html.match(new RegExp(`${label}</span><input[^>]*>`))![0];

describe("What is a season?", () => {
  it("says the spec's words, with the examples as plain rows", () => {
    const html = renderToStaticMarkup(createElement(SeasonIntro, { onDone: () => {} }));
    expect(text(html)).toBe(
      "What is a season? A season is a chapter of your life that you approach with intention. A semester at college A new chapter in your career A period of personal growth Have a conversation with the version of yourself at the end of this season. Write down your intentions today, and come back to reflect when the season ends. Create my season",
    );
    expect(html.match(/<button/g)).toHaveLength(1);
  });
});

describe("Define your season.", () => {
  const blank = renderToStaticMarkup(createElement(SeasonStep, { onDone: () => {} }));

  it("starts with no name, only the placeholder, and never the old example", () => {
    expect(field(blank, "Season name")).toContain('placeholder="Name your season"');
    expect(field(blank, "Season name")).toContain('value=""');
    expect(blank).not.toContain("Spring reset");
  });
  it("starts today and ends on no date", () => {
    expect(field(blank, "Start date")).toContain(`value="${logicalToday()}"`);
    expect(field(blank, "End date")).toContain('value=""');
  });
  it("opens on one optional free-text box, empty, with goals a quiet switch away", () => {
    expect(blank).toContain('placeholder="What do you want this chapter of your life to look like?"');
    expect(blank).toMatch(/Your intentions<\/label><span class="ob-season-optional">Optional<\/span>/);
    expect(blank).toMatch(/<textarea id="ob-intentions"[^>]*><\/textarea>/);
    expect(blank).toContain(">Write it as goals instead</button>");
    expect(blank).not.toContain("Goal 1");
  });
  it("keeps the starting-point prompts folded away, as text, out of the box", () => {
    const prompts = blank.match(/<details class="ob-season-prompts">.*?<\/details>/)![0];
    expect(prompts).not.toContain(" open");
    expect(text(prompts)).toBe(
      "Need a starting point? What are my priorities right now? What systems could help me stay consistent? What do I want to enjoy or experience? What would make me proud of this chapter?",
    );
  });
  it("shows the draft it's given, so Back and forward again finds what was typed", () => {
    const draft: SeasonDraft = { ...emptySeasonDraft("2026-12-18"), existing: null, name: "Senior year", starts: "2027-01-12", ends: "2027-05-09", freeText: "Finish strong.\n\nSleep." };
    const html = renderToStaticMarkup(createElement(SeasonStep, { onDone: () => {}, draft, onDraft: () => {} }));
    expect(field(html, "Season name")).toContain('value="Senior year"');
    expect(field(html, "Start date")).toContain('value="2027-01-12"');
    expect(field(html, "End date")).toContain('value="2027-05-09"');
    expect(html).toContain(">Finish strong.\n\nSleep.</textarea>");
  });
  it("shows a goals draft as goals, with the way back to free text", () => {
    const draft: SeasonDraft = { ...emptySeasonDraft("2026-12-18"), mode: "goals", goals: [{ id: 0, text: "Read" }] };
    const html = renderToStaticMarkup(createElement(SeasonStep, { onDone: () => {}, draft, onDraft: () => {} }));
    expect(html).toContain('aria-label="Goal 1"');
    expect(html).toContain(">Read</textarea>");
    expect(html).toContain(">Write it as free text instead</button>");
  });
});

describe("draftSeason", () => {
  const draft = (p: Partial<SeasonDraft>): SeasonDraft => ({ ...emptySeasonDraft("2026-12-18"), existing: null, name: "Spring", ...p });

  it("saves a season with no intentions, written either way", () => {
    expect(draftSeason(draft({}))).toMatchObject({ season: { name: "Spring", plan: "", starts: "2026-12-18", ends: null } });
    expect(draftSeason(draft({ mode: "goals" }))).toMatchObject({ season: { plan: "" }, goals: 0 });
  });
  it("keeps the intentions exactly as typed inside, dropping only the whitespace at the ends", () => {
    const typed = "  Be kinder to myself.\n\n  - not a goal, just a dash\n\tTabs\tand  double  spaces…  \n\n";
    expect(draftSeason(draft({ freeText: typed }))).toMatchObject({ season: { plan: typed.trim() } });
  });
  it("keeps a saved plan byte-for-byte when the box still says the same", () => {
    const existing: Season = { id: "s1", position: 1, name: "Spring", plan: "Run.\n", startsOn: "2026-12-18", endsOn: null, notes: [] };
    expect(draftSeason(draft({ existing, freeText: "Run." }))).toMatchObject({ season: { plan: "Run.\n" } });
  });
  it("trims the name, and turns empty dates into none", () => {
    expect(draftSeason(draft({ name: "  Spring  ", starts: "" }))).toMatchObject({ season: { name: "Spring", starts: null, ends: null } });
  });
  it("refuses no name, and an end before the start", () => {
    expect(draftSeason(draft({ name: " " }))).toEqual({ problem: "Give the season a name." });
    expect(draftSeason(draft({ starts: "2027-05-09", ends: "2027-01-12" }))).toEqual({ problem: "The end can't be before the start." });
    expect(draftSeason(draft({ starts: "2027-01-12", ends: "2027-01-12" }))).not.toHaveProperty("problem");
  });
});
