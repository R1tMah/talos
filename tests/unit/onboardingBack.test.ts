// Back through onboarding: the screen before each one, the goals read back out of the plan,
// and the season step editing the season it saved instead of adding a second.

import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  add: vi.fn(async (..._: unknown[]) => ({ status: "saved" as string, id: "s1" as string | undefined })),
  update: vi.fn(async (..._: unknown[]) => ({ status: "saved" as string })),
  setDates: vi.fn(async (..._: unknown[]) => ({ status: "saved" as string })),
}));

import { goalsPlan } from "@/lib/onboarding/goalsPlan";
import { onboardingScreens, type OnboardingScreen } from "@/lib/onboarding/onboardingScreens";
import { planGoals } from "@/lib/onboarding/planGoals";
import { previousScreen } from "@/lib/onboarding/previousScreen";
import { saveSeason } from "@/lib/onboarding/saveSeason";
import { screenStep } from "@/lib/onboarding/screenStep";
import type { SeasonWrites } from "@/lib/onboarding/SeasonWrites";
import type { Season } from "@/lib/seasonsData";

const writes = api as unknown as SeasonWrites;

// "Get in shape", so the targets screen is in the order.
const SHAPE = ["shape" as const];

beforeEach(() => {
  for (const f of Object.values(api)) f.mockClear();
});

describe("previousScreen", () => {
  it("goes back one screen at a time on a phone: intent ← text_size ← season intro ← season form ← tabs ← targets ← notifications ← laptop", () => {
    expect(previousScreen("intent", "phone", SHAPE)).toBeNull();
    expect(previousScreen("text_size", "phone", SHAPE)).toBe("intent");
    expect(previousScreen("season_intro", "phone", SHAPE)).toBe("text_size");
    expect(previousScreen("season", "phone", SHAPE)).toBe("season_intro");
    expect(previousScreen("tabs", "phone", SHAPE)).toBe("season");
    expect(previousScreen("targets", "phone", SHAPE)).toBe("tabs");
    expect(previousScreen("notifications", "phone", SHAPE)).toBe("targets");
    expect(previousScreen("laptop", "phone", SHAPE)).toBe("notifications");
  });
  it("goes from tabs back through the season form, its intro and Text size to What brings you here? on a computer too", () => {
    expect(previousScreen("intent", "computer", SHAPE)).toBeNull();
    expect(previousScreen("text_size", "computer", SHAPE)).toBe("intent");
    expect(previousScreen("season_intro", "computer", SHAPE)).toBe("text_size");
    expect(previousScreen("season", "computer", SHAPE)).toBe("season_intro");
    expect(previousScreen("tabs", "computer", SHAPE)).toBe("season");
  });
  it("goes from computer setup straight back to targets on a computer, which has no notifications", () => {
    expect(previousScreen("phone", "computer", SHAPE)).toBe("targets");
  });
  it("undoes what Continue does, for every screen after the first", () => {
    for (const kind of ["phone", "computer"] as const) {
      const screens: readonly OnboardingScreen[] = onboardingScreens(kind, SHAPE);
      for (const [i, s] of screens.entries()) expect(previousScreen(s, kind, SHAPE)).toBe(screens[i - 1] ?? null);
    }
  });
  it("lists the screens in the stored steps' order, finishing with finish", () => {
    expect([...new Set(onboardingScreens("phone", SHAPE).map(screenStep))]).toEqual(["intent", "season", "tabs", "notifications", "finish"]);
    expect([...new Set(onboardingScreens("computer", SHAPE).map(screenStep))]).toEqual(["intent", "season", "tabs", "finish"]);
  });
});

describe("planGoals", () => {
  it("reads back what goalsPlan wrote, multi-line goals included", () => {
    const goals = ["Lose 10 lb\nby cutting snacks", "Bench 225", "Read\nevery\nnight"];
    expect(planGoals(goalsPlan(goals))).toEqual({ opening: "", goals });
  });
  it("keeps a plan written some other way whole, as the opening note", () => {
    expect(planGoals("Get fit\n- Run\nfast")).toEqual({ opening: "Get fit\n- Run\nfast", goals: [] });
  });
});

describe("saveSeason", () => {
  const input = { name: "Spring", plan: "- Run", starts: "2026-12-12", ends: "2027-03-12" };
  const saved: Season = { id: "s1", position: 0, name: "Spring", plan: "- Run", startsOn: "2026-12-12", endsOn: "2027-03-12", notes: [] };

  it("adds the season the first time", async () => {
    expect(await saveSeason(writes, null, input)).toEqual({ status: "saved", id: "s1", added: true });
    expect(api.add).toHaveBeenCalledWith("Spring", "- Run", "2026-12-12", "2027-03-12");
  });

  it("edits that season when the step is continued again, never adding a second", async () => {
    const res = await saveSeason(writes, saved, { ...input, name: "Spring reset", plan: "- Run\n- Read", ends: "2027-04-01" });
    expect(res).toEqual({ status: "saved", id: "s1", added: false });
    expect(api.add).not.toHaveBeenCalled();
    expect(api.update).toHaveBeenCalledWith("s1", "Spring reset", "- Run\n- Read");
    expect(api.setDates).toHaveBeenCalledWith("s1", "2026-12-12", "2027-04-01");
  });

  it("writes nothing when nothing changed", async () => {
    expect((await saveSeason(writes, saved, input)).status).toBe("saved");
    expect(api.add).not.toHaveBeenCalled();
    expect(api.update).not.toHaveBeenCalled();
    expect(api.setDates).not.toHaveBeenCalled();
  });

  it("moves the start through setDates, leaving the name and plan alone", async () => {
    expect(await saveSeason(writes, saved, { ...input, starts: "2026-12-01" })).toEqual({ status: "saved", id: "s1", added: false });
    expect(api.setDates).toHaveBeenCalledWith("s1", "2026-12-01", "2027-03-12");
    expect(api.update).not.toHaveBeenCalled();
  });

  it("saves a season with no intentions and no dates", async () => {
    expect(await saveSeason(writes, null, { name: "Spring", plan: "", starts: null, ends: null })).toMatchObject({ status: "saved", added: true });
    expect(api.add).toHaveBeenCalledWith("Spring", "", null, null);
  });

  it("reports a refused edit", async () => {
    api.update.mockResolvedValueOnce({ status: "invalid" });
    expect((await saveSeason(writes, saved, { ...input, name: "" })).status).toBe("invalid");
  });
});
