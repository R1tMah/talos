// The Career setup: when it's asked, what it starts from, and how its answers map to trackers.
import { describe, expect, it } from "vitest";
import { applyCareerSetup } from "../../lib/careerSetup/applyCareerSetup";
import { careerArchiveChanges } from "../../lib/careerSetup/careerArchiveChanges";
import { careerFocused } from "../../lib/careerSetup/careerFocused";
import { careerSetupFrom } from "../../lib/careerSetup/careerSetupFrom";
import { careerTabs } from "../../lib/careerSetup/careerTabs";
import { DEFAULT_CAREER_SETUP } from "../../lib/careerSetup/DEFAULT_CAREER_SETUP";
import { setCareerTrack } from "../../lib/careerSetup/setCareerTrack";
import { toggleCareerModule } from "../../lib/careerSetup/toggleCareerModule";
import { onboardingScreens } from "../../lib/onboarding/onboardingScreens";
import { screenStep } from "../../lib/onboarding/screenStep";
import { startingPicks } from "../../lib/onboarding/startingPicks";
import { suggestedFor } from "../../lib/onboarding/suggestedFor";
import { SPECIALIST_TABS } from "../../lib/SPECIALIST_TABS";
import { visibleTabSections } from "../../lib/visibleTabSections";

const beta = visibleTabSections(false).flatMap((s) => s.keys as string[]);
const owner = visibleTabSections(true).flatMap((s) => s.keys as string[]);
const swe = setCareerTrack(DEFAULT_CAREER_SETUP, "swe", beta);
const health = { askFocus: false, focus: [], direction: null };

describe("when the Career setup is asked", () => {
  it("only with Career picked, after the areas and the health focus, on the intent step", () => {
    for (const kind of ["phone", "computer"] as const) {
      expect(onboardingScreens(kind, [], health, false)).not.toContain("career");
      const screens = onboardingScreens(kind, [], { ...health, askFocus: true }, true);
      expect(screens.slice(0, 3)).toEqual(["intent", "health_focus", "career"]);
      expect(onboardingScreens(kind, [], health, true).slice(0, 3)).toEqual(["intent", "career", "season_intro"]);
    }
    expect(screenStep("career")).toBe("intent");
  });
});

describe("defaults and skip", () => {
  it("start from a profession-neutral job search: Applications and Callbacks, no technical prep", () => {
    expect(DEFAULT_CAREER_SETUP).toEqual({ track: "general", modules: ["applications", "callbacks"] });
    expect(careerTabs(DEFAULT_CAREER_SETUP)).toEqual(["applications", "callbacks"]);
    // Skip keeps the default, which is exactly what Career turned on before the setup existed.
    expect(startingPicks([], ["job"], [], DEFAULT_CAREER_SETUP)).toEqual(startingPicks([], ["job"]));
    expect(startingPicks([], ["job"])).toEqual(["applications", "callbacks"]);
  });
  it("read from what's on: the default comes back from the default's switches", () => {
    expect(careerSetupFrom(["applications", "callbacks", "weight"])).toEqual(DEFAULT_CAREER_SETUP);
    expect(careerSetupFrom(["weight"])).toEqual({ track: "general", modules: ["applications"] });
    expect(careerSetupFrom(["applications", "leetcode"])).toEqual({ track: "swe", modules: ["applications", "leetcode"] });
    expect(careerSetupFrom(["contacts", "prep"])).toEqual({ track: "general", modules: ["applications", "prep", "contacts"] });
  });
});

describe("modules to trackers", () => {
  it("software engineering picks every specialist tracker the account can have; general drops them", () => {
    expect(swe.modules).toEqual(["applications", "callbacks", "leetcode", "sysdesign", "aiassisted"]);
    expect(setCareerTrack(DEFAULT_CAREER_SETUP, "swe", owner).modules).toContain("behavioral");
    expect(setCareerTrack(swe, "general", beta)).toEqual(DEFAULT_CAREER_SETUP);
  });
  it("the specialist trackers are on only under software engineering", () => {
    expect(careerTabs(swe)).toEqual(["applications", "callbacks", "leetcode", "sysdesign", "aiassisted"]);
    expect(careerTabs({ track: "general", modules: ["applications", "leetcode"] })).toEqual(["applications"]);
  });
  it("Applications always; Callbacks, Documents and resume, Preparation and Contacts toggle", () => {
    expect(toggleCareerModule(DEFAULT_CAREER_SETUP, "applications")).toBe(DEFAULT_CAREER_SETUP);
    expect(careerTabs(toggleCareerModule(DEFAULT_CAREER_SETUP, "callbacks"))).toEqual(["applications"]);
    expect(careerTabs({ track: "general", modules: [] })).toEqual(["applications"]);
    // Preparation, Contacts and Resume are switches of their own, under either track.
    expect(careerTabs({ track: "general", modules: ["applications", "prep", "contacts", "resume"] })).toEqual(["applications", "resume", "prep", "contacts"]);
    expect(careerTabs(toggleCareerModule(swe, "contacts"))).toContain("contacts");
    expect(startingPicks([], ["job"], [], toggleCareerModule(DEFAULT_CAREER_SETUP, "prep"))).toEqual(["applications", "callbacks", "prep"]);
  });
  it("only Career's trackers change: every other pick stays", () => {
    expect(applyCareerSetup(["weight", "applications", "callbacks", "personal"], swe)).toEqual(["weight", "personal", ...careerTabs(swe)]);
    expect(applyCareerSetup(["weight", "leetcode", "applications"], DEFAULT_CAREER_SETUP)).toEqual(["weight", "applications", "callbacks"]);
    expect(applyCareerSetup(["weight", "contacts", "applications"], DEFAULT_CAREER_SETUP)).toEqual(["weight", "applications", "callbacks"]);
  });
  it("a tech user starts the dashboard step with the specialist trackers on, a generic one without", () => {
    expect(startingPicks([], ["job", "shape"], [], swe)).toEqual(expect.arrayContaining([...SPECIALIST_TABS.filter((t) => t !== "behavioral"), "weight"]));
    for (const t of SPECIALIST_TABS) expect(startingPicks([], ["job"], [], DEFAULT_CAREER_SETUP)).not.toContain(t);
    // A return to the dashboard step keeps what it saved.
    expect(startingPicks(["applications"], ["job"], [], swe)).toEqual(["applications"]);
    // Without Career picked, answers left over do nothing.
    expect(startingPicks([], ["journal"], [], swe)).toEqual(["personal"]);
  });
  it("the picker says a specialist tracker was suggested for Career only when the setup turned it on", () => {
    expect(suggestedFor("leetcode", ["job"], [], swe)).toBe("Suggested for Career");
    expect(suggestedFor("leetcode", ["job"], [], DEFAULT_CAREER_SETUP)).toBeNull();
    expect(suggestedFor("callbacks", ["job"], [], { track: "general", modules: ["applications"] })).toBeNull();
    expect(suggestedFor("applications", ["job"])).toBe("Suggested for Career");
  });
});

describe("Settings > Career setup saves only switches", () => {
  it("archives or restores just Career's trackers that differ, and only ones the account can have", () => {
    const on = ["applications", "callbacks", "weight", "leetcode"];
    expect(careerArchiveChanges(on, careerSetupFrom(on), beta)).toEqual([]);
    expect(careerArchiveChanges(on, setCareerTrack(careerSetupFrom(on), "general", beta), beta)).toEqual([{ tab: "leetcode", archive: true }]);
    expect(careerArchiveChanges(["weight"], swe, beta)).toEqual([
      { tab: "applications", archive: false },
      { tab: "callbacks", archive: false },
      { tab: "leetcode", archive: false },
      { tab: "sysdesign", archive: false },
      { tab: "aiassisted", archive: false },
    ]);
    // Preparation, Contacts and Resume are switched like any other module.
    const all = ["applications", "callbacks", "prep", "contacts", "resume"];
    expect(careerArchiveChanges(all, toggleCareerModule(toggleCareerModule(careerSetupFrom(all), "prep"), "resume"), beta)).toEqual([
      { tab: "resume", archive: true },
      { tab: "prep", archive: true },
    ]);
    expect(careerArchiveChanges(["applications"], { track: "general", modules: ["applications", "contacts"] }, beta)).toEqual([{ tab: "contacts", archive: false }]);
    // Behavioral is the owner's: never switched for anyone else.
    expect(careerArchiveChanges(["applications"], { track: "swe", modules: ["applications", "behavioral"] }, beta)).toEqual([]);
  });
});

describe("focused or broad", () => {
  it("focused when career is most of what's on; a tie is broad", () => {
    expect(careerFocused(["applications", "callbacks"])).toBe(true);
    expect(careerFocused(["applications", "callbacks", "personal"])).toBe(true);
    expect(careerFocused(["applications", "callbacks", "weight", "nutrition"])).toBe(false);
    expect(careerFocused(["applications", "callbacks", "weight", "nutrition", "lifts"])).toBe(false);
    // Preparation, Contacts and Resume are Career's trackers too.
    expect(careerFocused(["applications", "callbacks", "prep", "weight", "nutrition"])).toBe(true);
    expect(careerFocused(careerTabs(swe).concat(["weight", "nutrition", "lifts"]))).toBe(true);
  });
});
