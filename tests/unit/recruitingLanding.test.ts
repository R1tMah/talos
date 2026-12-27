// 9H: bare /tabs/recruiting opens the Recruiting overview for everyone. Inside the Recruiting group
// when there is one; on its own for focused job seekers (whose Recruiting is split into cards) and
// ungrouped accounts. Its entry points follow Career setup's switches: specialist trackers only for
// those who chose them.

import { describe, expect, it } from "vitest";
import { CAREER_TRACKERS } from "@/lib/careerSetup/CAREER_TRACKERS";
import type { CareerSetup } from "@/lib/careerSetup/CareerSetup";
import { careerTabs } from "@/lib/careerSetup/careerTabs";
import { DEFAULT_CAREER_SETUP } from "@/lib/careerSetup/DEFAULT_CAREER_SETUP";
import { recruitingLanding } from "@/lib/recruiting/overview/recruitingLanding";
import { SPECIALIST_TABS } from "@/lib/SPECIALIST_TABS";

const ready = { groups: [], groupsFailed: false, archived: new Set<string>(), archivedFailed: false, owner: false, features: new Set<never>() };
/** The archive a Career setup leaves: every Career tracker it doesn't turn on. */
const archiveFor = (setup: CareerSetup) => new Set(CAREER_TRACKERS.filter((t) => !careerTabs(setup).includes(t)));

describe("where /tabs/recruiting opens", () => {
  it("waits for the groups, the switches and the owner flag", () => {
    expect(recruitingLanding({ ...ready, groups: null })).toBeUndefined();
    expect(recruitingLanding({ ...ready, archived: null })).toBeUndefined();
    expect(recruitingLanding({ ...ready, owner: null })).toBeUndefined();
  });

  it("opens inside the group that shows Applications, whatever it's named", () => {
    const groups = [{ id: "g-health", memberIds: ["weight", "lifts"] }, { id: "g-jobs", memberIds: ["callbacks", "applications"] }];
    expect(recruitingLanding({ ...ready, groups })).toEqual({ group: "g-jobs" });
  });

  it("stands alone when Recruiting was split into cards (focused) or the account has no groups", () => {
    const focused = [{ id: "g-health", memberIds: ["weight", "lifts"] }];
    expect(recruitingLanding({ ...ready, groups: focused, archived: archiveFor(DEFAULT_CAREER_SETUP) })).toHaveProperty("entries");
    expect(recruitingLanding({ ...ready, archived: archiveFor(DEFAULT_CAREER_SETUP) })).toHaveProperty("entries");
  });

  it("stands alone when the group's Applications is archived, and failed reads don't block it", () => {
    const groups = [{ id: "g-jobs", memberIds: ["applications", "callbacks"] }];
    // Preparation, Contacts and Resume have switches of their own, so they stay with Applications off.
    expect(recruitingLanding({ ...ready, groups, archived: new Set(["applications", ...SPECIALIST_TABS]) })).toEqual({ entries: ["callbacks", "resume", "prep", "contacts"] });
    expect(recruitingLanding({ ...ready, groups: null, groupsFailed: true })).toHaveProperty("entries");
    expect(recruitingLanding({ ...ready, archived: null, archivedFailed: true })).toHaveProperty("entries");
  });
});

describe("standalone entry points follow Career setup", () => {
  const entries = (setup: CareerSetup, owner = false) => {
    const l = recruitingLanding({ ...ready, archived: archiveFor(setup), owner });
    return l && "entries" in l ? l.entries : null;
  };

  it("a general job search (and Skip): Applications and Callbacks only; the modules picked join them; no specialist tracker", () => {
    expect(entries(DEFAULT_CAREER_SETUP)).toEqual(["applications", "callbacks"]);
    expect(entries({ track: "general", modules: ["applications"] })).toEqual(["applications"]);
    expect(entries({ track: "general", modules: ["applications", "contacts", "prep"] })).toEqual(["applications", "prep", "contacts"]);
  });

  it("a general search never shows a specialist tracker, even if one was picked before switching track", () => {
    const e = entries({ track: "general", modules: ["applications", "leetcode", "sysdesign"] })!;
    expect(e.filter((t) => (SPECIALIST_TABS as readonly string[]).includes(t))).toEqual([]);
  });

  it("software engineering's trackers show through Preparation, their hub, even with Preparation's own log off", () => {
    const swe = { track: "swe" as const, modules: ["applications", "callbacks", "leetcode", "behavioral"] };
    expect(entries(swe)).toEqual(["applications", "callbacks", "prep"]);
    expect(entries(swe, true)).toEqual(["applications", "callbacks", "prep"]);
    // Behavioral alone is the owner's: it keeps Preparation only for them.
    const behavioral = { track: "swe" as const, modules: ["applications", "behavioral"] };
    expect(entries(behavioral)).toEqual(["applications"]);
    expect(entries(behavioral, true)).toEqual(["applications", "prep"]);
  });
});
