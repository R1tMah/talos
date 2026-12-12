// Back through onboarding: the screen before each one, the goals read back out of the plan,
// and the season step editing the season it saved instead of adding a second.

import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  add: vi.fn(async (..._: unknown[]) => ({ status: "saved" as string, id: "s1" as string | undefined })),
  update: vi.fn(async (..._: unknown[]) => ({ status: "saved" as string })),
  setDates: vi.fn(async (..._: unknown[]) => ({ status: "saved" as string })),
}));
vi.mock("@/lib/seasonsData", () => ({ seasonsApi: api }));

import { goalsPlan } from "@/lib/onboarding/goalsPlan";
import { nextStep } from "@/lib/onboarding/nextStep";
import { ONBOARDING_SCREENS } from "@/lib/onboarding/onboardingScreens";
import { planGoals } from "@/lib/onboarding/planGoals";
import { previousScreen } from "@/lib/onboarding/previousScreen";
import { saveSeason } from "@/lib/onboarding/saveSeason";
import type { Season } from "@/lib/seasonsData";

beforeEach(() => {
  for (const f of Object.values(api)) f.mockClear();
});

describe("previousScreen", () => {
  it("goes back one screen at a time: season ← tabs ← targets ← first log ← notifications", () => {
    expect(previousScreen("season")).toBeNull();
    expect(previousScreen("tabs")).toBe("season");
    expect(previousScreen("targets")).toBe("tabs");
    expect(previousScreen("first_log")).toBe("targets");
    expect(previousScreen("notifications")).toBe("first_log");
  });
  it("undoes what Continue does, for every screen after the first", () => {
    for (const [i, s] of ONBOARDING_SCREENS.entries()) expect(previousScreen(s)).toBe(ONBOARDING_SCREENS[i - 1] ?? null);
  });
  it("lists the screens in the stored steps' order, targets inside tabs", () => {
    const stored = ONBOARDING_SCREENS.filter((s) => s !== "targets");
    for (let i = 0; i < stored.length - 1; i++) expect(nextStep(stored[i])).toBe(stored[i + 1]);
  });
});

describe("planGoals", () => {
  it("reads back what goalsPlan wrote, multi-line goals included", () => {
    const goals = ["Lose 10 lb\nby cutting snacks", "Bench 225", "Read\nevery\nnight"];
    expect(planGoals(goalsPlan(goals))).toEqual(goals);
  });
  it("keeps a plan written some other way, joined to the goal above", () => {
    expect(planGoals("Get fit\n- Run\nfast")).toEqual(["Get fit", "Run\nfast"]);
    expect(planGoals("")).toEqual([]);
  });
});

describe("saveSeason", () => {
  const input = { name: "Spring", plan: "- Run", starts: "2026-12-12", ends: "2027-03-12" };
  const saved: Season = { id: "s1", position: 0, name: "Spring", plan: "- Run", startsOn: "2026-12-12", endsOn: "2027-03-12", notes: [] };

  it("adds the season the first time", async () => {
    expect(await saveSeason(null, input)).toEqual({ status: "saved", id: "s1", added: true });
    expect(api.add).toHaveBeenCalledWith("Spring", "- Run", "2026-12-12", "2027-03-12");
  });

  it("edits that season when the step is continued again, never adding a second", async () => {
    const res = await saveSeason(saved, { ...input, name: "Spring reset", plan: "- Run\n- Read", ends: "2027-04-01" });
    expect(res).toEqual({ status: "saved", id: "s1", added: false });
    expect(api.add).not.toHaveBeenCalled();
    expect(api.update).toHaveBeenCalledWith("s1", "Spring reset", "- Run\n- Read");
    expect(api.setDates).toHaveBeenCalledWith("s1", "2026-12-12", "2027-04-01");
  });

  it("writes nothing when nothing changed", async () => {
    expect((await saveSeason(saved, input)).status).toBe("saved");
    expect(api.add).not.toHaveBeenCalled();
    expect(api.update).not.toHaveBeenCalled();
    expect(api.setDates).not.toHaveBeenCalled();
  });

  it("reports a refused edit", async () => {
    api.update.mockResolvedValueOnce({ status: "invalid" });
    expect((await saveSeason(saved, { ...input, name: "" })).status).toBe("invalid");
  });
});
