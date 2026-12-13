// "What brings you here?": which tabs the answers turn on and pre-check, the save (at least one
// answer, the typed text never logged), the first-log examples they pick, and where the step
// sits for a reopen.

import { describe, expect, it, vi } from "vitest";
import { flowScreen } from "@/lib/onboarding/flowScreen";
import { INTENT_OPTIONS } from "@/lib/onboarding/INTENT_OPTIONS";
import { intentTabs } from "@/lib/onboarding/intentTabs";
import { logExamples } from "@/lib/onboarding/logExamples";
import { saveIntents } from "@/lib/onboarding/saveIntents";
import { screenStep } from "@/lib/onboarding/screenStep";
import { startingPicks } from "@/lib/onboarding/startingPicks";
import type { Intent } from "@/lib/onboarding/types";
import { ARCHIVABLE, tabLabel, type TabKey } from "@/lib/tabs";

const store = () => ({ setIntents: vi.fn(async (..._: unknown[]) => {}), logEvent: vi.fn(async (..._: unknown[]) => {}) });

describe("intentTabs", () => {
  it("turns on exactly Weight, Nutrition, Lifts, Applications, Callbacks and LeetCode for shape and job", () => {
    expect(intentTabs(["shape", "job"])).toEqual(["weight", "nutrition", "lifts", "applications", "callbacks", "leetcode"]);
  });
  it("turns on nothing for Something else alone", () => {
    expect(intentTabs(["other"])).toEqual([]);
  });
  it("uses the screen's order, whatever order the answers come in", () => {
    expect(intentTabs(["habits", "journal"])).toEqual(["personal", "journal", "reminders"]);
  });
  it("names only real tabs: archivable keys, the always-on ones, Lifts and Reminders", () => {
    const real = [...ARCHIVABLE.map((t) => t.key as string), "weight", "nutrition", "lifts", "reminders"];
    for (const o of INTENT_OPTIONS) for (const t of o.tabs) expect(real, `${o.key}: ${t}`).toContain(t);
  });
});

describe("startingPicks with answers", () => {
  it("pre-checks Applications, Callbacks, LeetCode and Long Term for shape and job (Weight, Nutrition and Lifts are always on)", () => {
    expect(startingPicks([], ["shape", "job"]).map((k) => tabLabel(k as TabKey)).sort()).toEqual(["Applications", "Callbacks", "LeetCode", "Long Term"]);
  });
  it("pre-checks the two journals and Long Term for journal", () => {
    expect(startingPicks([], ["journal"]).sort()).toEqual(["journal", "longterm", "personal"]);
  });
  it("pre-checks Long Term for Something else alone, so the season banner stays reachable", () => {
    expect(startingPicks([], ["other"])).toEqual(["longterm"]);
  });
  it("lets the last visit's picks win over the answers (including unchecking Long Term)", () => {
    expect(startingPicks(["runs", "weight", "nutrition"], ["job"])).toEqual(["runs"]);
    expect(startingPicks(["weight", "nutrition"], ["shape"])).toEqual([]);
  });
  it("starts someone with no answers (past the step before it existed) with no optional picks (Long Term is always on)", () => {
    expect(startingPicks([], [])).toEqual([]);
  });
});

describe("saveIntents", () => {
  it("needs at least one answer, and saves nothing without one", async () => {
    const s = store();
    expect(await saveIntents([], "anything", s)).toBe("none");
    expect(s.setIntents).not.toHaveBeenCalled();
    expect(s.logEvent).not.toHaveBeenCalled();
  });
  it("counts Something else with no text as an answer", async () => {
    const s = store();
    expect(await saveIntents(["other"], "  ", s)).toBe("saved");
    expect(s.setIntents).toHaveBeenCalledWith(["other"], null);
    expect(s.logEvent).toHaveBeenCalledWith("intent_chosen", { intents: ["other"], other_text: false });
  });
  it("keeps the trimmed text, and logs only that there was some", async () => {
    const s = store();
    await saveIntents(["shape", "other"], " learn piano ", s);
    expect(s.setIntents).toHaveBeenCalledWith(["shape", "other"], "learn piano");
    expect(s.logEvent).toHaveBeenCalledWith("intent_chosen", { intents: ["shape", "other"], other_text: true });
    expect(JSON.stringify(s.logEvent.mock.calls)).not.toContain("piano");
  });
  it("drops text left in the box after Something else was unticked", async () => {
    const s = store();
    await saveIntents(["job"], "learn piano", s);
    expect(s.setIntents).toHaveBeenCalledWith(["job"], null);
    expect(s.logEvent).toHaveBeenCalledWith("intent_chosen", { intents: ["job"], other_text: false });
  });
  it("throws when the answers didn't save, without logging", async () => {
    const s = store();
    s.setIntents.mockRejectedValueOnce(new Error("offline"));
    await expect(saveIntents(["job"] as Intent[], "", s)).rejects.toThrow("offline");
    expect(s.logEvent).not.toHaveBeenCalled();
  });
});

describe("logExamples with answers", () => {
  it("leads with Weight's for shape and Applications' for job", () => {
    expect(logExamples([], ["shape"])[0]).toBe("168.4 this morning");
    expect(logExamples([], ["job"])[0]).toBe("applied to Stripe, new grad SWE");
    expect(logExamples(["leetcode", "weight", "nutrition"], ["journal"])).toEqual([
      "journal: good day, long walk after dinner", "work: shipped the login fix", "did Two Sum, easy, 12 min",
    ]);
  });
  it("has one for habits", () => {
    expect(logExamples([], ["habits"])[0]).toMatch(/^remind me/);
  });
  it("falls back to the picked tabs for Something else alone", () => {
    expect(logExamples(["applications"], ["other"])).toEqual(logExamples(["applications"]));
  });
});

describe("the intent step for a reopen", () => {
  it("is its own stored step, shown as its own screen on both devices", () => {
    expect(screenStep("intent")).toBe("intent");
    expect(flowScreen("intent", "phone", false, null)).toBe("intent");
    expect(flowScreen("intent", "computer", false, null)).toBe("intent");
  });
});
