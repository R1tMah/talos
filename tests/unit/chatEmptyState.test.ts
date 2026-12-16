import { describe, expect, it } from "vitest";
import { emptyState } from "@/lib/chat/emptyState";

const ALL_OPTIONAL_ARCHIVED = ["runs", "applications", "callbacks", "leetcode", "sysdesign", "aiassisted", "behavioral", "personal", "chess", "learning", "experiences", "talos"];

describe("emptyState", () => {
  it("new user with Weight + Nutrition only (Mom/Dad/Nish): shows tutorial, Weight, both Nutrition pills, and today", () => {
    const res = emptyState({
      archivedTabs: new Set(ALL_OPTIONAL_ARCHIVED),
      aiOff: false,
      isNewUser: true,
      hasPlaid: false,
      savedMeals: [],
      customJournals: [],
    });
    expect(res.heading).toBe("Less time tracking. More time living.");
    expect(res.subtext).toContain("matching tracker");
    expect(res.subtext).toContain("confirm");
    expect(res.placeholder).toBe("Log an entry or check today’s totals");
    expect(res.pills).toEqual([
      { text: "168.4", label: "Weigh-in" },
      { text: "chipotle chicken bowl", label: "Estimate" },
      { text: "2 eggs 140 cal 12g protein", label: "Exact food" },
      { text: "today", label: "Today's totals" },
    ]);
  });

  it("new user with Weight + Applications + LeetCode and Nutrition archived (Yashas/Michael): omits food & calories copy", () => {
    const res = emptyState({
      archivedTabs: new Set(["nutrition", "runs", "callbacks", "personal", "experiences"]),
      aiOff: false,
      isNewUser: true,
      hasPlaid: false,
      savedMeals: [{ name: "Chipotle" }],
      customJournals: [],
    });
    expect(res.heading).toBe("Less time tracking. More time living.");
    expect(res.subtext).toBe("Chat saves entries to the matching tracker. You can also add entries directly in each tracker.");
    expect(res.placeholder).toBe("Log an entry or check today’s totals");
    expect(res.pills.map((p) => p.label)).toEqual(["Weigh-in", "Application", "LeetCode", "Today's totals"]);
    expect(res.pills.some((p) => p.label === "Estimate" || p.label === "Exact food" || p.label === "Saved meal")).toBe(false);
  });

  it("new user with Weight + Personal Journal only (Prabhath): shows Weight, Journal, Today's totals, and Reminder", () => {
    const res = emptyState({
      archivedTabs: new Set(["nutrition", "runs", "applications", "callbacks", "leetcode", "experiences"]),
      aiOff: false,
      isNewUser: true,
      hasPlaid: false,
      savedMeals: [],
      customJournals: [],
    });
    expect(res.subtext).toBe("Chat saves entries to the matching tracker. You can also add entries directly in each tracker.");
    expect(res.placeholder).toBe("Log an entry or check today’s totals");
    expect(res.pills).toEqual([
      { text: "168.4", label: "Weigh-in" },
      { text: "journal: ", label: "Journal" },
      { text: "today", label: "Today's totals" },
      { text: "remind me to call dentist tomorrow", label: "Reminder" },
    ]);
  });

  it("returning user with Saved Meals: keeps manual entry guidance and puts up to 2 Saved Meals + today first", () => {
    const res = emptyState({
      archivedTabs: new Set(["applications", "leetcode", "experiences"]),
      aiOff: false,
      isNewUser: false,
      hasPlaid: false,
      savedMeals: [{ name: "Protein Oats" }, { name: "Chicken Bowl" }, { name: "Eggs" }],
      customJournals: [],
    });
    expect(res.heading).toBeUndefined();
    expect(res.subtext).toContain("directly in each tracker");
    expect(res.pills).toEqual([
      { text: "Protein Oats", label: "Saved meal" },
      { text: "Chicken Bowl", label: "Saved meal" },
      { text: "today", label: "Today's totals" },
      { text: "168.4", label: "Weigh-in" },
    ]);
  });

  it("No-AI mode (Bruce): hides AI-only examples and shows Quick log copy + placeholder", () => {
    const resNew = emptyState({
      archivedTabs: new Set(["applications", "leetcode", "experiences"]),
      aiOff: true,
      isNewUser: true,
      hasPlaid: true,
      savedMeals: [{ name: "Morning Shake" }],
      customJournals: [],
    });
    expect(resNew.heading).toBe("Quick log");
    expect(resNew.subtext).toContain("without AI");
    expect(resNew.placeholder).toBe("Log an entry or check today’s totals");
    expect(resNew.pills).toEqual([
      { text: "168.4", label: "Weight" },
      { text: "Morning Shake", label: "Saved meal" },
      { text: "journal: ", label: "Personal journal" },
      { text: "today", label: "Today's totals" },
    ]);

    const resReturning = emptyState({
      archivedTabs: new Set(["applications", "leetcode", "experiences"]),
      aiOff: true,
      isNewUser: false,
      hasPlaid: true,
      savedMeals: [{ name: "Morning Shake" }],
      customJournals: [],
    });
    expect(resReturning.heading).toBeUndefined();
    expect(resReturning.subtext).toContain("without AI");
    expect(resReturning.pills).toEqual(resNew.pills);
  });

  it("never shows a Spending pill when hasPlaid is false, and includes Spending only when hasPlaid is true and room allows", () => {
    const nonOwner = emptyState({
      archivedTabs: new Set(["nutrition", "applications", "leetcode", "personal", "experiences"]),
      aiOff: false,
      isNewUser: true,
      hasPlaid: false,
      savedMeals: [],
      customJournals: [],
    });
    expect(nonOwner.pills.some((p) => p.label === "Spending")).toBe(false);

    const owner = emptyState({
      archivedTabs: new Set(["nutrition", "applications", "leetcode", "personal", "experiences"]),
      aiOff: false,
      isNewUser: true,
      hasPlaid: true,
      savedMeals: [],
      customJournals: [],
    });
    expect(owner.pills.some((p) => p.label === "Spending" && p.text === "$14.50 lunch")).toBe(true);
  });

  it("caps pills at 4, picks at most 1 per active tab when >= 3 other tabs are active, and falls back to custom journal", () => {
    const res = emptyState({
      archivedTabs: new Set(["personal"]),
      aiOff: false,
      isNewUser: true,
      hasPlaid: true,
      savedMeals: [],
      customJournals: [{ name: "Gratitude" }],
    });
    expect(res.pills).toHaveLength(4);
    expect(res.pills.map((p) => p.label)).toEqual(["Weigh-in", "Estimate", "Application", "LeetCode"]);

    const customJournalOnly = emptyState({
      archivedTabs: new Set(["nutrition", "applications", "leetcode", "personal", "experiences"]),
      aiOff: false,
      isNewUser: true,
      hasPlaid: false,
      savedMeals: [],
      customJournals: [{ name: "Gratitude" }],
    });
    expect(customJournalOnly.pills.some((p) => p.text === "Gratitude: " && p.label === "Gratitude")).toBe(true);
  });
});
