import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ChatEmptyState } from "@/components/ChatEmptyState";
import { readFileSync } from "node:fs";
import { visibleChatTabs } from "@/lib/visibleChatTabs";
import { emptyState } from "@/lib/chat/emptyState";

const enabledTrackers = (archived: string[], hasPlaid = false) =>
  new Set(visibleChatTabs({
    archived: new Set(archived),
    owner: hasPlaid,
    features: hasPlaid ? new Set(["plaid"]) : null,
  }).map((tab) => tab.key));

const ALL_OPTIONAL_ARCHIVED = ["runs", "applications", "callbacks", "leetcode", "sysdesign", "aiassisted", "behavioral", "personal", "chess", "learning", "experiences", "talos"];

describe("emptyState", () => {
  it("new user with Weight + Nutrition only (Mom/Dad/Nish): shows tutorial, Weight, both Nutrition pills, and today", () => {
    const res = emptyState({
      enabledTrackers: enabledTrackers(ALL_OPTIONAL_ARCHIVED),
      aiOff: false,
      isNewUser: true,
      savedMeals: [],
      customJournals: [],
    });
    expect(res.heading).toBe("Log an entry with Chat");
    expect(res.subtext).toContain("matching tracker");
    expect(res.subtext).toContain("confirm");
    expect(res.placeholder).toBe("Type an entry…");
    expect(res.pills).toEqual([
      { text: "168.4", label: "Weigh-in" },
      { text: "chipotle chicken bowl", label: "Estimate" },
      { text: "2 eggs 140 cal 12g protein", label: "Exact food" },
      { text: "today", label: "Today's totals" },
    ]);
  });

  it("new user with Weight + Applications + LeetCode and Nutrition archived (Yashas/Michael): omits food & calories copy", () => {
    const res = emptyState({
      enabledTrackers: enabledTrackers(["nutrition", "runs", "callbacks", "personal", "experiences"]),
      aiOff: false,
      isNewUser: true,
      savedMeals: [{ name: "Chipotle" }],
      customJournals: [],
    });
    expect(res.heading).toBe("Log an entry with Chat");
    expect(res.subtext).toBe("Chat entries appear in the matching tracker. You can also add an entry manually in each tracker.");
    expect(res.placeholder).toBe("Type an entry…");
    expect(res.pills.map((p) => p.label)).toEqual(["Weigh-in", "Application", "LeetCode", "Today's totals"]);
    expect(res.pills.some((p) => p.label === "Estimate" || p.label === "Exact food" || p.label === "Saved meal")).toBe(false);
  });

  it("new user with Weight + Personal Journal only (Prabhath): shows Weight, Journal and Today's totals", () => {
    const res = emptyState({
      enabledTrackers: enabledTrackers(["nutrition", "runs", "applications", "callbacks", "leetcode", "experiences"]),
      aiOff: false,
      isNewUser: true,
      savedMeals: [],
      customJournals: [],
    });
    expect(res.subtext).toBe("Chat entries appear in the matching tracker. You can also add an entry manually in each tracker.");
    expect(res.placeholder).toBe("Type an entry…");
    expect(res.pills).toEqual([
      { text: "168.4", label: "Weigh-in" },
      { text: "personal journal: ", label: "Personal Journal" },
      { text: "today", label: "Today's totals" },
    ]);
  });

  it("returning user with Saved Meals: keeps manual entry guidance and puts up to 2 Saved Meals + today first", () => {
    const res = emptyState({
      enabledTrackers: enabledTrackers(["applications", "leetcode", "experiences"]),
      aiOff: false,
      isNewUser: false,
      savedMeals: [{ name: "Protein Oats" }, { name: "Chicken Bowl" }, { name: "Eggs" }],
      customJournals: [],
    });
    expect(res.heading).toBeUndefined();
    expect(res.subtext).toContain("add an entry manually");
    expect(res.pills).toEqual([
      { text: "Protein Oats", label: "Saved meal" },
      { text: "Chicken Bowl", label: "Saved meal" },
      { text: "today", label: "Today's totals" },
      { text: "168.4", label: "Weigh-in" },
    ]);
  });

  it("No-AI mode (Bruce): hides AI-only examples and shows Quick log copy + placeholder", () => {
    const resNew = emptyState({
      enabledTrackers: enabledTrackers(["applications", "leetcode", "experiences"], true),
      aiOff: true,
      isNewUser: true,
      savedMeals: [{ name: "Morning Shake" }],
      customJournals: [],
    });
    expect(resNew.heading).toBe("Quick log");
    expect(resNew.subtext).toContain("without AI");
    expect(resNew.placeholder).toBe("Type an entry…");
    expect(resNew.pills).toEqual([
      { text: "168.4", label: "Weight" },
      { text: "Morning Shake", label: "Saved meal" },
      { text: "personal journal: ", label: "Personal Journal" },
      { text: "today", label: "Today's totals" },
    ]);

    const resReturning = emptyState({
      enabledTrackers: enabledTrackers(["applications", "leetcode", "experiences"], true),
      aiOff: true,
      isNewUser: false,
      savedMeals: [{ name: "Morning Shake" }],
      customJournals: [],
    });
    expect(resReturning.heading).toBeUndefined();
    expect(resReturning.subtext).toContain("without AI");
    expect(resReturning.pills).toEqual(resNew.pills);
  });

  it("never shows a Spending pill when hasPlaid is false, and includes Spending only when hasPlaid is true and room allows", () => {
    const nonOwner = emptyState({
      enabledTrackers: enabledTrackers(["nutrition", "applications", "leetcode", "personal", "experiences"]),
      aiOff: false,
      isNewUser: true,
      savedMeals: [],
      customJournals: [],
    });
    expect(nonOwner.pills.some((p) => p.label === "Spending")).toBe(false);

    const owner = emptyState({
      enabledTrackers: enabledTrackers(["nutrition", "applications", "leetcode", "personal", "experiences"], true),
      aiOff: false,
      isNewUser: true,
      savedMeals: [],
      customJournals: [],
    });
    expect(owner.pills.some((p) => p.label === "Spending" && p.text === "$14.50 lunch")).toBe(true);
  });

  it("caps pills at 4, picks at most 1 per active tab when >= 3 other tabs are active, and falls back to custom journal", () => {
    const res = emptyState({
      enabledTrackers: enabledTrackers(["personal"], true),
      aiOff: false,
      isNewUser: true,
      savedMeals: [],
      customJournals: [{ name: "Gratitude" }],
    });
    expect(res.pills).toHaveLength(4);
    expect(res.pills.map((p) => p.label)).toEqual(["Weigh-in", "Estimate", "Application", "LeetCode"]);

    const customJournalOnly = emptyState({
      enabledTrackers: enabledTrackers(["nutrition", "applications", "leetcode", "personal", "experiences"]),
      aiOff: false,
      isNewUser: true,
      savedMeals: [],
      customJournals: [{ name: "Gratitude" }],
    });
    expect(customJournalOnly.pills.some((p) => p.text === "Gratitude: " && p.label === "Gratitude")).toBe(true);
  });
});

describe("first-time Chat", () => {
  it("labels the examples visibly and offers them as buttons", () => {
    const markup = renderToStaticMarkup(createElement(ChatEmptyState, {
      pills: [{ text: "168.4", label: "Weigh-in" }],
      onPick: () => {},
    }));
    expect(markup).toContain(">Example messages · Select one to edit before sending</p>");
    expect(markup).toContain('<button type="button"');
    expect(markup).toContain(">168.4</span>");
  });


  it.each([false, true])("omits archived tracker examples and irrelevant totals with AI off = %s", (aiOff) => {
    const res = emptyState({
      enabledTrackers: enabledTrackers([...ALL_OPTIONAL_ARCHIVED, "weight", "nutrition", "spending"], true),
      aiOff,
      isNewUser: true,
      savedMeals: [{ name: "Morning Shake" }],
      customJournals: [],
    });
    expect(res.pills).toEqual([]);
  });

  it("only offers totals when they can show a tracker, including for returning users", () => {
    const res = emptyState({
      enabledTrackers: new Set(["applications"]),
      aiOff: false,
      isNewUser: false,
      savedMeals: [],
      customJournals: [],
    });
    expect(res.pills).toEqual([{ text: "applied to Stripe", label: "Application" }]);
  });

  it("keeps the primary navigation and Home quick entry pointed at Chat", () => {
    const nav = readFileSync("components/TabBar.tsx", "utf8");
    const home = readFileSync("app/tabs/page.tsx", "utf8");
    expect(nav).toContain('href: "/chat", label: "Chat"');
    expect(home).toMatch(/className="btn btn-primary btn-block" href="\/chat">\s*<IconChat[^>]*\/> \{aiOff \? "Quick log" : "Log with Chat"\}/);
  });
});
