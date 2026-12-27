// Learning and Behavioral Mocks are the owner's alone for now (lib/ownerOnlyTabs.ts): no one else
// gets either from a tab picker, a Home or Interviews card, Settings, an export, chat, or by
// typing the address, and their API routes answer 403 before any model call. The database keeps
// both archived for them (20261213160000_learning_behavioral_owner_only; tests/db/
// learning_behavioral_owner_only.sql). The interview-day sheet's side is in connectorSlice3.test.ts.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ owner: null as boolean | null, session: null as unknown }));
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => state.owner }));
vi.mock("@/lib/features/useFeatures", () => ({ useFeatures: () => new Set(["google"]) }));
vi.mock("@/lib/archivedTabs", () => ({ useArchivedTabs: () => ({ archived: new Set<string>(), failed: false, reload: () => {} }) }));
vi.mock("@/lib/homeStats", () => ({ useHomeStats: () => ({ data: null, failed: false }) }));
vi.mock("@/lib/mock/data", () => ({ useMockHistory: () => ({ rows: [], failed: false }), lastAnswer: () => null }));
vi.mock("@/lib/settingsData", () => ({
  settingsApi: {},
  useSettings: () => ({
    data: {
      targets: { calories: 2200, protein: 180 }, restSeconds: 90, plans: [], savedMeals: 0, contextBlurb: "",
      confidence: 0.9, timezone: "America/New_York", chessUsername: null, eodFromHour: 18,
    },
    failed: false,
    reload: async () => {},
  }),
}));
vi.mock("@/lib/homeCardsData", () => ({ useHomeCards: () => ({ config: null, failed: false, save: () => {} }) }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/components/AccountSection", () => ({ AccountSection: () => null }));
vi.mock("@/components/BackupRow", () => ({ BackupRow: () => null }));
vi.mock("@/components/FeatureSwitches", () => ({ FeatureSwitches: () => null }));
vi.mock("@/components/FeedbackRows", () => ({ FeedbackRows: () => null }));
vi.mock("@/components/MockModelSettings", () => ({ MockModelSettings: () => "MOCK-MODEL-SETTINGS" }));
vi.mock("@/lib/agent/server", () => ({ sessionUser: async () => state.session, userDb: async () => null }));

const { default: SettingsPage } = await import("@/app/settings/advanced/page");
const { default: BehavioralMocksSettingsPage } = await import("@/app/settings/behavioral-mocks/page");
const { default: HomeCardsPage } = await import("@/app/settings/cards/page");
const { TabSections } = await import("@/components/TabSections");
const { default: BehavioralPage } = await import("@/app/tabs/behavioral/page");
const { groupCardShown } = await import("@/lib/groupCardShown");
const { cardAvailable } = await import("@/lib/cardAvailable");
const { prepToolsOn } = await import("@/lib/prep/prepToolsOn");
const { OwnerOnly } = await import("@/components/OwnerOnly");
const { visibleTabSections } = await import("@/lib/visibleTabSections");
const { visibleHomeCards } = await import("@/lib/visibleHomeCards");
const { shownExports } = await import("@/lib/shownExports");
const { tabShown } = await import("@/lib/tabShown");
const { archivedMessage } = await import("@/lib/agent/archive");
const { CHAT_TABS } = await import("@/lib/tabs");

const ROUTES = {
  "mock/start": await import("@/app/api/mock/start/route"),
  "mock/grade": await import("@/app/api/mock/grade/route"),
  "learning/curriculums": await import("@/app/api/learning/curriculums/route"),
  "learning/modules": await import("@/app/api/learning/modules/route"),
  "learning/recalibrate": await import("@/app/api/learning/recalibrate/route"),
  "learning/tutor": await import("@/app/api/learning/tutor/route"),
};

const TABS = ["learning", "behavioral"] as const;

const as = (owner: boolean | null, el: Parameters<typeof renderToStaticMarkup>[0]) => {
  state.owner = owner;
  return renderToStaticMarkup(el);
};

describe("Learning and Behavioral Mocks, the owner's alone", () => {
  it("the tab pickers (onboarding's tab step and Settings > Tabs) list neither for anyone else, or before is_owner() answers", () => {
    for (const owner of [false, null]) {
      const keys = visibleTabSections(owner).flatMap((s) => s.keys);
      for (const t of TABS) expect(keys).not.toContain(t);
      const html = as(owner, createElement(TabSections, { isOn: () => true, onToggle: () => {} }));
      expect(html).not.toContain("Learning");
      expect(html).not.toContain("Behavioral Mocks");
    }
    const keys = visibleTabSections(true).flatMap((s) => s.keys);
    for (const t of TABS) expect(keys).toContain(t);
    const html = as(true, createElement(TabSections, { isOn: () => true, onToggle: () => {} }));
    expect(html).toContain('aria-label="Learning on"');
    expect(html).toContain('aria-label="Behavioral Mocks on"');
  });

  it("Home and Watch show neither card to anyone else, even unarchived; the owner sees both unless archived", () => {
    for (const t of TABS) {
      expect(tabShown(t, new Set(), false)).toBe(false);
      expect(tabShown(t, new Set(), null)).toBe(false);
      expect(tabShown(t, null, false)).toBe(false);
      expect(tabShown(t, new Set(), true)).toBe(true);
      expect(tabShown(t, new Set([t]), true)).toBe(false);
    }
    expect(tabShown("runs", new Set(), false)).toBe(true);
  });

  it("Home and a group show no Learning card, and Preparation no Behavioral section, to anyone else", () => {
    for (const owner of [false, null]) {
      expect(groupCardShown("learning", new Set(), owner), `learning ${owner}`).toBe(false);
      expect(cardAvailable("learning", owner, null), `learning ${owner}`).toBe(false);
      expect(prepToolsOn(new Set(), owner), `${owner}`).not.toContain("behavioral");
    }
    expect(groupCardShown("learning", new Set(), true)).toBe(true);
    expect(groupCardShown("learning", new Set(["learning"]), true)).toBe(false);
    expect(prepToolsOn(new Set(), true)).toContain("behavioral");
    expect(prepToolsOn(new Set(["behavioral"]), true)).not.toContain("behavioral");
    // Behavioral is a section of Preparation now, not a card of its own, for the owner too.
    for (const owner of [true, false]) expect(cardAvailable("behavioral", owner, null)).toBe(false);
  });

  it("typing the address shows anyone else a plain notice instead of the screen", () => {
    const screen = createElement(OwnerOnly, { tab: "learning", back: "/tabs", children: "THE-SCREEN" });
    expect(as(false, screen)).not.toContain("THE-SCREEN");
    expect(as(false, screen)).toContain("Learning isn&#x27;t part of the beta yet.");
    expect(as(null, screen)).not.toContain("THE-SCREEN");
    expect(as(true, screen)).toContain("THE-SCREEN");
    const behavioral = as(false, createElement(BehavioralPage));
    expect(behavioral).toContain("Behavioral Mocks isn&#x27;t part of the beta yet.");
    expect(behavioral).not.toContain("New behavioral mock");
  });

  it("Settings hides the mock model picker and the Learning home card from anyone else", () => {
    expect(as(false, createElement(SettingsPage))).not.toContain("/settings/behavioral-mocks");
    expect(as(null, createElement(SettingsPage))).not.toContain("/settings/behavioral-mocks");
    expect(as(true, createElement(SettingsPage))).toContain("/settings/behavioral-mocks");
    expect(as(false, createElement(BehavioralMocksSettingsPage))).not.toContain("MOCK-MODEL-SETTINGS");
    expect(as(null, createElement(BehavioralMocksSettingsPage))).not.toContain("MOCK-MODEL-SETTINGS");
    expect(as(true, createElement(BehavioralMocksSettingsPage))).toContain("MOCK-MODEL-SETTINGS");
    expect(visibleHomeCards(false).map((c) => c.key)).not.toContain("learning");
    expect(as(false, createElement(HomeCardsPage))).not.toContain("/settings/cards/learning");
    expect(as(true, createElement(HomeCardsPage))).toContain("/settings/cards/learning");
  });

  it("neither is a chat tab or an export for anyone else", () => {
    for (const t of TABS) {
      expect(CHAT_TABS.some((c) => (c.key as string) === t)).toBe(false);
      for (const owner of [false, null]) expect(shownExports(new Set(["google"]), owner).some((e) => e.archive === t)).toBe(false);
      expect(archivedMessage(t, false)).toContain("isn't part of the beta yet");
      expect(archivedMessage(t, true)).toContain("Unarchive it");
    }
  });
});

describe("the Learning and mock API routes", () => {
  const db = (owner: boolean) => ({
    rpc: async (fn: string) => (fn === "is_owner" ? { data: owner, error: null } : { data: null, error: { message: fn } }),
    from: () => {
      throw new Error("read a table");
    },
  });
  const post = () => new Request("http://test/api", { method: "POST", body: "not json", headers: { "content-type": "application/json" } });
  beforeEach(() => {
    state.session = null;
  });

  it.each(Object.keys(ROUTES))("%s answers 403 to anyone but the owner, before reading anything", async (name) => {
    state.session = { db: db(false), userId: "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b" };
    expect((await ROUTES[name as keyof typeof ROUTES].POST(post())).status).toBe(403);
  });

  it.each(Object.keys(ROUTES))("%s answers 401 when signed out", async (name) => {
    expect((await ROUTES[name as keyof typeof ROUTES].POST(post())).status).toBe(401);
  });

  it.each(Object.keys(ROUTES))("%s lets the owner through to the request itself", async (name) => {
    state.session = { db: db(true), userId: "440421a2-aa8b-4990-875e-f1433dd8be01" };
    expect((await ROUTES[name as keyof typeof ROUTES].POST(post())).status).toBe(400);
  });
});
