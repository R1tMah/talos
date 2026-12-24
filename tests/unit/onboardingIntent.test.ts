// "What areas of your life would you like to track?": which tabs the answers turn on and pre-check
// (from the answers alone), how the picker says so, the save (at least one answer, the typed text
// never logged), the first-log examples they pick, and where the step sits for a reopen.

import { describe, expect, it, vi } from "vitest";
import { flowScreen } from "@/lib/onboarding/flowScreen";
import { INTENT_OPTIONS } from "@/lib/onboarding/INTENT_OPTIONS";
import { intentTabs } from "@/lib/onboarding/intentTabs";
import { logExamples } from "@/lib/onboarding/logExamples";
import { saveIntents } from "@/lib/onboarding/saveIntents";
import { screenStep } from "@/lib/onboarding/screenStep";
import { startingPicks } from "@/lib/onboarding/startingPicks";
import { suggestedFor } from "@/lib/onboarding/suggestedFor";
import { readFileSync } from "node:fs";
import { visibleTabSections } from "@/lib/visibleTabSections";
import { SPECIALIST_TABS } from "@/lib/SPECIALIST_TABS";
import type { Intent } from "@/lib/onboarding/types";
import { ARCHIVABLE, tabLabel, type TabKey } from "@/lib/tabs";

const store = () => ({ setIntents: vi.fn(async (..._: unknown[]) => {}), logEvent: vi.fn(async (..._: unknown[]) => {}) });

describe("intentTabs", () => {
  it("turns on exactly Weight, Nutrition, Lifts, Applications and Callbacks for shape and job", () => {
    expect(intentTabs(["shape", "job"])).toEqual(["weight", "nutrition", "lifts", "applications", "callbacks"]);
  });
  it("never turns on a software-engineering tracker, from any area or any mix of them", () => {
    const all = INTENT_OPTIONS.map((o) => o.key);
    for (let mask = 1; mask < 1 << all.length; mask++) {
      const intents = all.filter((_, i) => mask & (1 << i));
      for (const t of SPECIALIST_TABS) {
        expect(intentTabs(intents), intents.join(",")).not.toContain(t);
        expect(startingPicks([], intents), intents.join(",")).not.toContain(t);
        expect(suggestedFor(t, intents), intents.join(",")).toBeNull();
      }
    }
  });
  it("Career says nothing technical: no LeetCode, mocks or OAs in its words", () => {
    const career = INTENT_OPTIONS.find((o) => o.key === "job")!;
    expect(career.description).not.toMatch(/leetcode|system design|mock|\bOA\b|coding/i);
  });
  it("turns on nothing for Something else alone", () => {
    expect(intentTabs(["other"])).toEqual([]);
  });
  it("uses the screen's order, whatever order the answers come in", () => {
    expect(intentTabs(["habits", "journal"])).toEqual(["personal", "reminders"]);
  });
  it("names only real tabs: archivable keys, Lifts and Reminders", () => {
    const real = [...ARCHIVABLE.map((t) => t.key as string), "lifts", "reminders"];
    for (const o of INTENT_OPTIONS) for (const t of o.tabs) expect(real, `${o.key}: ${t}`).toContain(t);
  });
});

describe("the areas", () => {
  it("keep the stored keys, in the screen's order", () => {
    expect(INTENT_OPTIONS.map((o) => o.key)).toEqual(["shape", "job", "journal", "habits", "other"]);
  });
  it("are the five areas, with no Finances", () => {
    expect(INTENT_OPTIONS.map((o) => o.label)).toEqual(["Health & fitness", "Career", "Personal life", "Habits & routines", "Something else"]);
  });
  it("each name every tracker they turn on in their description", () => {
    for (const o of INTENT_OPTIONS) {
      for (const t of o.tabs) {
        const label = t === "reminders" ? "Reminders" : tabLabel(t as TabKey);
        expect(o.description, `${o.key}: ${t}`).toContain(label);
      }
      expect(o.description, o.key).not.toContain("!");
    }
  });
});

describe("suggestedFor", () => {
  it("names the chosen area that turned a tracker on", () => {
    expect(suggestedFor("lifts", ["job", "shape"])).toBe("Suggested for Health & fitness");
    expect(suggestedFor("callbacks", ["job", "shape"])).toBe("Suggested for Career");
    expect(suggestedFor("personal", ["journal"])).toBe("Suggested for Personal life");
  });
  it("says nothing for a tracker no chosen area turns on", () => {
    expect(suggestedFor("lifts", ["job"])).toBeNull();
    expect(suggestedFor("runs", ["shape", "job", "journal", "habits", "other"])).toBeNull();
    expect(suggestedFor("weight", [])).toBeNull();
  });
  it("marks exactly what a first visit starts with", () => {
    for (const intents of [["shape"], ["job", "journal"], ["shape", "job", "journal", "habits", "other"], ["other"]]) {
      const marked = ARCHIVABLE.map((t) => t.key as string).filter((k) => suggestedFor(k, intents));
      expect(marked, intents.join(",")).toEqual(startingPicks([], intents));
    }
  });
});

describe("startingPicks with answers", () => {
  it("depends only on its arguments: no clock, no globals, and its inputs untouched", () => {
    const saved: string[] = [];
    const intents = ["shape", "journal"];
    const first = startingPicks(saved, intents);
    const g = globalThis as { seasonDraft?: unknown };
    g.seasonDraft = { goals: ["run a marathon", "apply to 50 jobs"] };
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2031-06-15T12:00:00Z"));
    try {
      expect(startingPicks(saved, intents)).toEqual(first);
    } finally {
      vi.useRealTimers();
      delete g.seasonDraft;
    }
    expect(saved).toEqual([]);
    expect(intents).toEqual(["shape", "journal"]);
  });
  it("reads nothing from the season: neither it nor what it imports mention one", () => {
    for (const f of ["startingPicks", "intentTabs", "INTENT_OPTIONS"]) {
      const src = readFileSync(`lib/onboarding/${f}.ts`, "utf8");
      expect(src.match(/^import .*$/gm)?.join("\n") ?? "", f).not.toMatch(/season/i);
    }
  });
  it("only ever picks trackers every account has a switch for, so each suggestion can be switched off", () => {
    const beta = visibleTabSections(false).flatMap((s) => s.keys as string[]);
    for (let mask = 0; mask < 1 << INTENT_OPTIONS.length; mask++) {
      const intents = INTENT_OPTIONS.filter((_, i) => mask & (1 << i)).map((o) => o.key);
      for (const k of startingPicks([], intents)) expect(beta, `${intents.join(",")}: ${k}`).toContain(k);
    }
  });
  it("pre-checks Weight, Nutrition, Lifts, Applications and Callbacks for shape and job (Long Term is always on)", () => {
    expect(startingPicks([], ["shape", "job"]).map((k) => tabLabel(k as TabKey)).sort()).toEqual([
      "Applications", "Callbacks", "Lifts", "Nutrition", "Weight",
    ]);
  });
  it("pre-checks Personal Journal for journal", () => {
    expect(startingPicks([], ["journal"])).toEqual(["personal"]);
  });
  it("pre-checks nothing for Something else alone (Long Term is always on, so the season banner stays reachable)", () => {
    expect(startingPicks([], ["other"])).toEqual([]);
  });
  it("lets the last visit's picks win over the answers", () => {
    expect(startingPicks(["runs", "weight", "nutrition"], ["job"]).sort()).toEqual(["nutrition", "runs", "weight"]);
    expect(startingPicks(["weight", "nutrition"], ["shape"]).sort()).toEqual(["nutrition", "weight"]);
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
    expect(logExamples([], ["job"])[0]).toBe("applied to Stripe, account manager");
    expect(logExamples(["leetcode", "weight", "nutrition"], ["journal"])).toEqual([
      "personal: good day, long walk after dinner", "did Two Sum, easy, 12 min", "168.4 this morning",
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

it("suggests the chosen health trackers alongside other areas while respecting saved picks", () => {
  expect(startingPicks([], ["shape", "journal"], ["activity", "strength"]).sort()).toEqual(["lifts", "personal", "runs"]);
  expect(startingPicks(["personal"], ["shape", "journal"], ["activity"])).toEqual(["personal"]);
  expect(startingPicks([], ["shape"], ["logging"])).toEqual(startingPicks([], ["shape"]));
  expect(suggestedFor("runs", ["shape"], ["activity"])).toBe("Suggested for Health & fitness");
  expect(suggestedFor("weight", ["shape"], ["activity"])).toBeNull();
});
