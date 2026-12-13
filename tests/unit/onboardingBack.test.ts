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
import { onboardingScreens, type OnboardingScreen } from "@/lib/onboarding/onboardingScreens";
import { planGoals } from "@/lib/onboarding/planGoals";
import { previousScreen } from "@/lib/onboarding/previousScreen";
import { saveSeason } from "@/lib/onboarding/saveSeason";
import { screenStep } from "@/lib/onboarding/screenStep";
import type { Season } from "@/lib/seasonsData";

// "Get in shape", so the targets screen is in the order.
const SHAPE = ["shape" as const];

beforeEach(() => {
  for (const f of Object.values(api)) f.mockClear();
});

describe("previousScreen", () => {
  it("goes back one screen at a time on a phone: intent ← season ← tabs ← targets ← notifications ← first log ← finish on laptop", () => {
    expect(previousScreen("intent", "phone", SHAPE)).toBeNull();
    expect(previousScreen("season", "phone", SHAPE)).toBe("intent");
    expect(previousScreen("tabs", "phone", SHAPE)).toBe("season");
    expect(previousScreen("targets", "phone", SHAPE)).toBe("tabs");
    expect(previousScreen("notifications", "phone", SHAPE)).toBe("targets");
    expect(previousScreen("first_log", "phone", SHAPE)).toBe("notifications");
    expect(previousScreen("laptop", "phone", SHAPE)).toBe("first_log");
  });
  it("goes from the season back to What brings you here? on a computer too", () => {
    expect(previousScreen("intent", "computer", SHAPE)).toBeNull();
    expect(previousScreen("season", "computer", SHAPE)).toBe("intent");
  });
  it("goes from first log straight back to targets on a computer, which has no notifications", () => {
    expect(previousScreen("first_log", "computer", SHAPE)).toBe("targets");
  });
  it("goes from the phone QR screen back to first log on a computer", () => {
    expect(previousScreen("phone", "computer", SHAPE)).toBe("first_log");
  });
  it("undoes what Continue does, for every screen after the first", () => {
    for (const kind of ["phone", "computer"] as const) {
      const screens: readonly OnboardingScreen[] = onboardingScreens(kind, SHAPE);
      for (const [i, s] of screens.entries()) expect(previousScreen(s, kind, SHAPE)).toBe(screens[i - 1] ?? null);
    }
  });
  it("lists the screens in the stored steps' order, notifications before the first log", () => {
    expect([...new Set(onboardingScreens("phone", SHAPE).map(screenStep))]).toEqual(["intent", "season", "tabs", "notifications", "first_log", "finish"]);
    expect([...new Set(onboardingScreens("computer", SHAPE).map(screenStep))]).toEqual(["intent", "season", "tabs", "first_log", "finish"]);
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
