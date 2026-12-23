// Talos Improvements is the owner's alone (lib/ownerOnlyTabs.ts): no one else sees its Settings
// row, its section in the tab pickers, its EOD target or its export, and chat tells them where
// ideas go instead of saving one. The database keeps it archived for them
// (20261213150000_talos_owner_only; scripts/check-talos-owner-only.mjs); the connector side is in
// connector.test.ts and oauth.test.ts.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ owner: null as boolean | null }));
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => state.owner }));
vi.mock("@/lib/features/useFeatures", () => ({ useFeatures: () => new Set(["google"]) }));
vi.mock("@/lib/archivedTabs", () => ({ useArchivedTabs: () => ({ archived: new Set(["talos"]), failed: false, reload: () => {} }) }));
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
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/components/AccountSection", () => ({ AccountSection: () => null }));
vi.mock("@/components/BackupRow", () => ({ BackupRow: () => null }));
vi.mock("@/components/FeatureSwitches", () => ({ FeatureSwitches: () => null }));
vi.mock("@/components/FeedbackRows", () => ({ FeedbackRows: () => null }));
vi.mock("@/components/MockModelSettings", () => ({ MockModelSettings: () => null }));

const { default: AdvancedSettingsPage } = await import("@/app/settings/advanced/page");
const { default: SettingsPage } = await import("@/app/settings/page");
const { default: TalosAppPage } = await import("@/app/settings/app/page");
const { TabSections } = await import("@/components/TabSections");
const { shownExports } = await import("@/lib/shownExports");
const { archivedMessage } = await import("@/lib/agent/archive");
const { run } = await import("@/lib/agent/run");
const { ARCHIVABLE } = await import("@/lib/tabs");
const { OWNER_ONLY_TABS } = await import("@/lib/ownerOnlyTabs");
const OTHERS = ARCHIVABLE.length - OWNER_ONLY_TABS.length;

const as = (owner: boolean | null, el: Parameters<typeof renderToStaticMarkup>[0]) => {
  state.owner = owner;
  return renderToStaticMarkup(el);
};
const sections = () => createElement(TabSections, { isOn: () => true, onToggle: () => {} });

describe("Talos Improvements, the owner's alone", () => {
  it("Settings > Talos shows its row to the owner only, and Settings counts only the tabs a user can see", () => {
    expect(as(false, createElement(TalosAppPage))).not.toContain("/settings/talos");
    expect(as(null, createElement(TalosAppPage))).not.toContain("/settings/talos");
    expect(as(true, createElement(TalosAppPage))).toContain("/settings/talos");
    expect(as(true, createElement(AdvancedSettingsPage))).toContain(`${ARCHIVABLE.length - 1} shown · 1 hidden`);
    expect(as(false, createElement(SettingsPage))).toContain(`${OTHERS} shown · 0 hidden`);
  });

  it("the tab pickers have no TALOS section for anyone else, or before is_owner() answers", () => {
    for (const owner of [false, null]) {
      const html = as(owner, sections());
      expect(html).not.toContain("Talos Improvements");
      expect(html).not.toMatch(/>TALOS</);
      expect(html.match(/role="switch"/g)).toHaveLength(OTHERS);
    }
  });

  it("the owner's tab pickers still have it", () => {
    const html = as(true, sections());
    expect(html).toMatch(/>TALOS</);
    expect(html).toContain('aria-label="Talos Improvements on"');
    expect(html.match(/role="switch"/g)).toHaveLength(ARCHIVABLE.length);
  });

  it("Settings > Export lists it for the owner only", () => {
    const keys = (owner: boolean | null) => shownExports(new Set(["google"]), owner).map((e) => e.key as string);
    expect(keys(false)).not.toContain("talos");
    expect(keys(null)).not.toContain("talos");
    expect(keys(true)).toContain("talos");
    expect(keys(true).filter((k) => !keys(false).includes(k))).toEqual(["journal", "content", "talos", "beta_candidates"]);
  });

  it("an archived owner-only tab tells anyone else where ideas go; the owner is told to unarchive", () => {
    expect(archivedMessage("talos", false)).toContain("Send feedback");
    expect(archivedMessage("talos", undefined)).toContain("Send feedback");
    expect(archivedMessage("talos", true)).toBe("Talos Improvements is archived. Unarchive it to log there.");
    expect(archivedMessage("runs", false)).toBe("Runs is archived. Unarchive it to log there.");
  });

  it("chat doesn't save 'add to talos: X' for anyone else, by prefix or by chip, and touches nothing", async () => {
    const db = new Proxy({}, { get: () => { throw new Error("chat touched the database"); } });
    const base = { db: db as never, today: "2026-12-12", meals: [], foods: [], archived: new Set(["talos"]), owner: false };
    const propose = async () => {
      throw new Error("proposed");
    };
    for (const ctx of [{ ...base, text: "add to talos: dark mode" }, { ...base, text: "dark mode", tab: "talos" as const }]) {
      const out = await run(ctx, 0.8, propose);
      expect(out.cards).toEqual([{ kind: "failed", detail: archivedMessage("talos", false) }]);
    }
  });
});
