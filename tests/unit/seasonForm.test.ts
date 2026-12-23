// "Define your season.": the form starts empty with the user's own words to come, keeps what's
// typed through a trip Back (the flow holds the draft), and saves the intentions as typed.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: {}, rpc: () => new Promise(() => {}) }) }));

import { SeasonExampleSheet } from "@/components/onboarding/SeasonExampleSheet";
import { SeasonIntro } from "@/components/onboarding/SeasonIntro";
import { SeasonStep } from "@/components/onboarding/SeasonStep";
import { logicalToday } from "@/lib/date";
import { draftSeason } from "@/lib/onboarding/draftSeason";
import { emptySeasonDraft } from "@/lib/onboarding/emptySeasonDraft";
import type { SeasonDraft } from "@/lib/onboarding/SeasonDraft";
import type { Season } from "@/lib/seasonsData";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const field = (html: string, label: string) => html.match(new RegExp(`${label}</span><input[^>]*>`))![0];

describe("Let's make a season.", () => {
  it("says the spec's words, with the examples as plain rows", () => {
    const html = renderToStaticMarkup(createElement(SeasonIntro, { onDone: () => {} }));
    expect(text(html)).toBe(
      "Let’s make a season. A season is a chapter of your life that you approach with intention. A semester at college A new chapter in your career A period of personal growth Have a conversation with the version of yourself at the end of this season. Write down your intentions today, and come back to reflect when the season ends. Create my season",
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
  it("starts today and ends three months later", () => {
    expect(field(blank, "Start date")).toContain(`value="${logicalToday()}"`);
    expect(field(blank, "End date")).toContain(`value="${emptySeasonDraft(logicalToday()).ends}"`);
  });
  it("ends three calendar months on, or on the last day of a shorter month", () => {
    expect(emptySeasonDraft("2026-12-18").ends).toBe("2027-03-18");
    expect(emptySeasonDraft("2026-11-30").ends).toBe("2027-02-28");
    expect(emptySeasonDraft("2027-11-30").ends).toBe("2028-02-29");
    expect(emptySeasonDraft("2027-01-31").ends).toBe("2027-04-30");
  });
  it("opens on one optional free-text box, empty, with goals a quiet switch away", () => {
    expect(blank).toContain('placeholder="What do you want this chapter of your life to look like?"');
    expect(blank).toMatch(/Your intentions<\/label><span class="ob-season-optional">Optional<\/span>/);
    expect(blank).toMatch(/<textarea id="ob-intentions"[^>]*><\/textarea>/);
    expect(blank).not.toContain("Goal 1");
  });
  it("shows onboarding's Free text / Goals control and See an example button without a draft too", () => {
    expect(blank).toContain('aria-pressed="true">Free text</button>');
    expect(blank).toContain('aria-pressed="false">Goals</button>');
    expect(blank).toMatch(/class="btn">See an example<\/button>.*<textarea id="ob-intentions"/);
    expect(blank).not.toContain("instead</button>");
  });
  it("offers no starting-point prompts or other suggestions", () => {
    expect(blank).not.toContain("<details");
    expect(blank).not.toContain("Need a starting point?");
    for (const prompt of ["priorities right now", "stay consistent", "enjoy or experience", "proud of this chapter"]) expect(blank).not.toContain(prompt);
  });
  it("has a See an example button, with the example closed until it's tapped", () => {
    expect(blank).toContain(">See an example</button>");
    expect(blank).not.toContain("An example season");
  });
  it("shows the example season word for word, to read only", () => {
    const html = renderToStaticMarkup(createElement(SeasonExampleSheet, { onClose: () => {} }));
    expect(html).not.toMatch(/<(input|textarea)/);
    expect(text(html).replace(/’/g, "'")).toBe(
      "An example season Spring 2027 January 25 – May 14, 2027 Okay last semester was a lot. I said yes to way too many things and sleep and the gym were the first things to go. Keeping it simpler this time. Sleep 7–8 hours. Late is fine, just get the hours in. No phone in bed. Gym 4x a week, and hoop on weekends when I can. Trying to be around 175 by May. Recruiting: 10 leetcode problems a week, keep applying, follow up with people instead of waiting. Cook at least twice a week. Ordering every night is killing my wallet too. Go to class, at least the ones I actually like. Less screen time. Mostly just instagram honestly. Have fun. Everyone's back this semester so don't spend it all in my room. 7 goals, all doable if I don't overload myself again. If I get the first 3 down the rest kind of follow. See you in May. Update, May 14 Pretty good semester honestly. Not perfect but way better than the last one. Pros: Sleep was actually consistent and I can tell how much it helped Gym 4x most weeks, down 9 lbs Made two final rounds, got one offer Spent a lot of time with friends Cons: Cooking happened like twice total lol Screen time crept back up around finals I'd give it an 8/10. Next season: actually learn to cook.",
    );
  });
  it("shows the draft it's given, so Back and forward again finds what was typed", () => {
    const draft: SeasonDraft = { ...emptySeasonDraft("2026-12-18"), existing: null, name: "Senior year", starts: "2027-01-12", ends: "2027-05-09", freeText: "Finish strong.\n\nSleep." };
    const html = renderToStaticMarkup(createElement(SeasonStep, { onDone: () => {}, draft, onDraft: () => {} }));
    expect(field(html, "Season name")).toContain('value="Senior year"');
    expect(field(html, "Start date")).toContain('value="2027-01-12"');
    expect(field(html, "End date")).toContain('value="2027-05-09"');
    expect(html).toContain('aria-pressed="true">Free text</button>');
    expect(html).toContain('aria-pressed="false">Goals</button>');
    expect(html).toMatch(/class="btn">See an example<\/button>.*<textarea id="ob-intentions"/);
    expect(html).toContain(">Finish strong.\n\nSleep.</textarea>");
  });
  it("shows a goals draft as goals, with the way back to free text", () => {
    const draft: SeasonDraft = { ...emptySeasonDraft("2026-12-18"), mode: "goals", goals: [{ id: 0, text: "Read" }] };
    const html = renderToStaticMarkup(createElement(SeasonStep, { onDone: () => {}, draft, onDraft: () => {} }));
    expect(html).toContain('aria-label="Goal 1"');
    expect(html).toContain(">Read</textarea>");
    expect(html).toContain('aria-pressed="false">Free text</button>');
    expect(html).toContain('aria-pressed="true">Goals</button>');
  });
});

describe("draftSeason", () => {
  const draft = (p: Partial<SeasonDraft>): SeasonDraft => ({ ...emptySeasonDraft("2026-12-18"), existing: null, name: "Spring", ...p });

  it("saves a season with no intentions, written either way", () => {
    expect(draftSeason(draft({}))).toMatchObject({ season: { name: "Spring", plan: "", starts: "2026-12-18", ends: "2027-03-18" } });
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
    expect(draftSeason(draft({ name: "  Spring  ", starts: "", ends: "" }))).toMatchObject({ season: { name: "Spring", starts: null, ends: null } });
  });
  it("refuses no name, and an end before the start", () => {
    expect(draftSeason(draft({ name: " " }))).toEqual({ problem: "Give the season a name." });
    expect(draftSeason(draft({ starts: "2027-05-09", ends: "2027-01-12" }))).toEqual({ problem: "The end can't be before the start." });
    expect(draftSeason(draft({ starts: "2027-01-12", ends: "2027-01-12" }))).not.toHaveProperty("problem");
  });
});
