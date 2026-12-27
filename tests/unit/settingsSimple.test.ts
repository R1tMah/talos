// Settings simplification: Advanced accordion, About Talos Technical view owner-only,
// Google owner-only and hidden/degraded, dark default with explicit System option,
// honest Tabs list, Long Term always on, and Chess archivable & archived by default.

import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  owner: null as boolean | null,
  directoryRead: "loaded" as "loaded" | "loading" | "failed",
  features: new Set<string>(),
  archived: new Set<string>(["chess", "talos", "learning", "behavioral"]),
}));

vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => state.owner }));
vi.mock("@/lib/features/useFeatures", () => ({ useFeatures: () => state.features }));
vi.mock("@/lib/archivedTabs", () => ({
  useArchivedTabs: () => ({ archived: state.archived, failed: false, reload: () => {} }),
  setTabArchived: async () => true,
}));
vi.mock("@/lib/ai/useAiOff", () => ({ useAiOff: () => false }));
vi.mock("@/lib/settingsData", () => ({
  settingsApi: {},
  useSettings: () => ({
    data: state.directoryRead !== "loaded" ? null : {
      targets: { calories: 2200, protein: 180 }, restSeconds: 90, plans: [], savedMeals: 0, contextBlurb: "",
      confidence: 0.9, timezone: "America/New_York", chessUsername: null, eodFromHour: 22,
    },
    failed: state.directoryRead === "failed",
    reload: async () => {},
  }),
}));
vi.mock("@/lib/aboutData", () => ({ useAboutEdits: () => ({ edits: {}, save: async () => true }) }));
vi.mock("@/lib/seasonsData", () => ({
  seasonsApi: {},
  useSeasons: () => ({ rows: [{ id: "s1", position: 1, name: "Spring", plan: "Ship", startsOn: null, endsOn: null, notes: [] }], failed: false, reload: async () => {} }),
}));
vi.mock("@/lib/chessData", () => ({
  chessNotesApi: {},
  useChess: () => ({ data: null, failed: false, off: true, loading: false, reload: () => {} }),
  useChessNotes: () => ({ notes: {}, loaded: true, reload: async () => {} }),
}));
vi.mock("@/lib/undo", () => ({ dataChanged: () => {}, showToast: () => {}, useDataChanged: () => {} }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) }) }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: () => {} }) }));
vi.mock("@/components/AccountSection", () => ({ AccountSection: () => null }));
vi.mock("@/components/BackupRow", () => ({ BackupRow: () => null }));
vi.mock("@/components/FeedbackRows", () => ({ FeedbackRows: () => null }));
vi.mock("@/components/MockModelSettings", () => ({ MockModelSettings: () => null }));
vi.mock("@/components/InboxSettings", () => ({ InboxSettings: () => "INBOX-SETTINGS" }));
vi.mock("@/components/WeeklyEmailSettings", () => ({ WeeklyEmailSettings: () => "WEEKLY-SETTINGS" }));
vi.mock("@/components/ExportButton", () => ({ ExportButton: () => null }));

const { default: ExportAllPage } = await import("@/app/settings/export/page");
const { default: SettingsPage } = await import("@/app/settings/page");
const { default: AdvancedSettingsPage } = await import("@/app/settings/advanced/page");
const { default: ApplicationsSettingsPage } = await import("@/app/settings/applications/page");
const { default: FeaturesSettingsPage } = await import("@/app/settings/features/page");
const { default: IntegrationsSettingsPage } = await import("@/app/settings/integrations/page");
const { default: TalosAppPage } = await import("@/app/settings/app/page");
const { default: DataSettingsPage } = await import("@/app/settings/data/page");
const { default: AboutPage } = await import("@/app/settings/about/page");
const { default: TabsSettingsPage } = await import("@/app/settings/tabs/page");
const { default: InboxSettingsPage } = await import("@/app/settings/inbox/page");
const { default: WeeklyEmailPage } = await import("@/app/settings/weekly-email/page");
const { InboxBanner } = await import("@/components/InboxBanner");
const { LongTermScreen } = await import("@/components/LongTerm");
const { TrackerPicker } = await import("@/components/onboarding/TrackerPicker");
const { themeScript } = await import("@/lib/themeScript");
const { FEATURES, OWNER_ONLY_FEATURES } = await import("@/lib/features/Feature");
const { ARCHIVABLE, CHAT_TABS } = await import("@/lib/tabs");
const { TAB_SECTIONS } = await import("@/lib/tabSections");
const { visibleTabSections } = await import("@/lib/visibleTabSections");
const { shownExports } = await import("@/lib/shownExports");
const { longterm: longtermExport } = await import("@/lib/exports/longterm");
const { chess: chessExport } = await import("@/lib/exports/chess");
const { OWNER_ONLY_TABS } = await import("@/lib/ownerOnlyTabs");

const ROOT = new URL("../../", import.meta.url).pathname;
const read = (p: string) => readFileSync(`${ROOT}${p}`, "utf8");

const render = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

beforeEach(() => {
  state.owner = false;
  state.directoryRead = "loaded";
  state.features = new Set();
  state.archived = new Set(["chess", "talos", "learning", "behavioral"]);
});

describe("1 & 2. Settings multi-page sections, Advanced, and About Talos", () => {
  it("groups Settings into clickable section headers linking to dedicated pages, with Chat rows in Advanced", () => {
    const html = render(createElement(SettingsPage));
    for (const href of [
      "/settings/account", "/settings/targets", "/settings/health", "/settings/career", "/settings/logging", "/settings/tabs",
      "/settings/appearance", "/settings/notifications", "/settings/weekly-email",
      "/settings/features", "/settings/applications", "/settings/app", "/settings/help",
      "/settings/data", "/settings/advanced",
    ]) {
      expect(html).toContain(`href="${href}"`);
    }
    expect(html.indexOf(">Advanced<")).toBeGreaterThan(html.indexOf(">Data<"));
    // End of day is the owner's alone for now (eodOwnerOnly.test.ts).
    expect(html).not.toContain("/settings/eod");

    for (const owner of [false, true]) {
      state.owner = owner;
      const adv = render(createElement(AdvancedSettingsPage));
      expect(adv).not.toContain(">Chat<");
      for (const label of ["Auto-save confidence", "Timezone", "/settings/chat-history", "/settings/api-usage"]) {
        expect(adv).toContain(label);
      }
    }
  });

  it("puts everyday user settings and Help before secondary options", () => {
    const html = render(createElement(SettingsPage));
    const links = [...html.matchAll(/href="\/settings\/([^"]+)"/g)].map((match) => match[1]);
    expect(links.slice(0, 9)).toEqual(["account", "tabs", "cards", "health", "career", "targets", "notifications", "appearance", "help"]);
  });

  it.each(["loading", "failed"] as const)("keeps directory links available when values are %s", (read) => {
    state.directoryRead = read;
    const html = render(createElement(SettingsPage));
    for (const href of ["/settings/account", "/settings/logging", "/settings/appearance", "/settings/help", "/settings/data"]) {
      expect(html).toContain(`href="${href}"`);
    }
    expect(html).not.toContain("kcal");
    expect(html.includes(">Retry<")).toBe(read === "failed");
  });

  it("puts About Talos and Data near the top for the owner", () => {
    expect(render(createElement(AdvancedSettingsPage))).toContain("/settings/about");
    expect(render(createElement(SettingsPage))).not.toContain("/settings/about");

    state.owner = true;
    expect(render(createElement(AdvancedSettingsPage))).not.toContain("/settings/about");
    const html = render(createElement(SettingsPage));
    expect(html.indexOf('href="/settings/account"')).toBeLessThan(html.indexOf('href="/settings/data"'));
    expect(html.indexOf('href="/settings/data"')).toBeLessThan(html.indexOf('href="/settings/about"'));
    expect(html.indexOf('href="/settings/about"')).toBeLessThan(html.indexOf('href="/settings/targets"'));
  });

  it.each(["loaded", "loading", "failed"] as const)("keeps owner sections in Advanced when values are %s", (read) => {
    state.owner = true;
    state.directoryRead = read;
    const index = render(createElement(SettingsPage));
    const advanced = render(createElement(AdvancedSettingsPage));
    for (const section of [
      "appearance", "weekly-email", "features", "watch", "integrations",
      "applications", "behavioral-mocks", "eod", "tabs", "logging",
    ]) {
      const link = `href="/settings/${section}"`;
      expect(index).not.toContain(link);
      expect(advanced).toContain(link);
    }
  });

  it("puts Copy as markdown ahead of tracker selection for the owner", () => {
    for (const owner of [true, false]) {
      state.owner = owner;
      const html = render(createElement(ExportAllPage));
      const copy = html.indexOf(">Copy as markdown<");
      const selection = html.indexOf(">Select all<");
      expect(copy).toBeGreaterThan(0);
      expect(selection).toBeGreaterThan(0);
      expect(copy < selection).toBe(owner);
      expect(html.indexOf(">Download<")).toBeGreaterThan(selection);
    }
  });

  it("hides the Technical view toggle and full context copy on About Talos from non-owners, and keeps them for the owner", () => {
    for (const owner of [false, null]) {
      state.owner = owner;
      const html = render(createElement(AboutPage));
      expect(html).not.toContain(">Technical<");
      expect(html).not.toContain("Copy full context");
      const data = render(createElement(DataSettingsPage));
      expect(data).not.toContain("Copy app context");
      expect(data).not.toContain("Copy user context");
    }
    state.owner = true;
    const ownerHtml = render(createElement(AboutPage));
    expect(ownerHtml).toContain(">General<");
    expect(ownerHtml).toContain(">Technical<");
    expect(ownerHtml).toContain("Copy full context");
  });

  it("puts the owner's context copies on Settings > Data after the exports and before Import, and not on Settings > Talos", () => {
    state.owner = true;
    const talos = render(createElement(TalosAppPage));
    expect(talos).not.toContain("Copy app context");
    expect(talos).not.toContain("Copy user context");
    const data = render(createElement(DataSettingsPage));
    const order = ["Export trackers", "Export review packet", "Copy user context", "Copy app context", "Import applications"]
      .map((label) => data.indexOf(`>${label}<`));
    expect(order.every((at) => at > 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(data).toContain("What beta users see");
    expect(data).toContain("General + Technical + docs");
  });
});

describe("3. Google is owner-only and degrades cleanly", () => {
  it("marks google (and all feature switches) as owner-only", () => {
    expect(OWNER_ONLY_FEATURES).toContain("google");
    expect([...OWNER_ONLY_FEATURES].sort()).toEqual([...FEATURES].sort());
  });

  it("hides Google switches and Inbox updates from non-owners in Settings, while keeping Weekly email for everyone", () => {
    state.owner = false;
    state.features = new Set();
    expect(render(createElement(FeaturesSettingsPage))).not.toContain("Google (Inbox scan");
    expect(render(createElement(IntegrationsSettingsPage))).not.toContain("Google (Inbox scan");
    expect(render(createElement(ApplicationsSettingsPage))).not.toContain("/settings/inbox");
    expect(render(createElement(SettingsPage))).toContain("/settings/weekly-email");

    state.owner = true;
    state.features = new Set(["google"]);
    // Google moved to Settings > Integrations with Plaid; Features keeps Portfolio and Custom tools.
    expect(render(createElement(FeaturesSettingsPage))).not.toContain("Google (Inbox scan");
    const intHtml = render(createElement(IntegrationsSettingsPage));
    expect(intHtml).toContain("Google (Inbox scan, Calendar)");
    expect(intHtml).not.toContain("Google (Inbox scan, Calendar, emails)");
    expect(render(createElement(ApplicationsSettingsPage))).toContain("/settings/inbox");
    expect(render(createElement(AdvancedSettingsPage))).toContain("/settings/weekly-email");
  });

  it("degrades Inbox settings cleanly when google is off, while Weekly email stays open", () => {
    state.features = new Set();
    expect(render(createElement(InboxSettingsPage))).not.toContain("INBOX-SETTINGS");
    expect(render(createElement(WeeklyEmailPage))).toContain("WEEKLY-SETTINGS");
    expect(render(createElement(InboxBanner))).toBe("");

    state.features = new Set(["google"]);
    expect(render(createElement(InboxSettingsPage))).toContain("INBOX-SETTINGS");
    expect(render(createElement(WeeklyEmailPage))).toContain("WEEKLY-SETTINGS");
  });

  it("Weekly email settings no longer gates on Google or mentions Gmail", () => {
    const src = read("components/WeeklyEmailSettings.tsx");
    expect(src).not.toContain("googleApi");
    expect(src).not.toContain("Connect Google");
    expect(src).not.toContain("Reconnect Google");
    expect(src).not.toContain("your Gmail");
    expect(src).toContain("auth.getClaims");
  });
});

describe("4. Dark mode default with explicit System choice", () => {
  const runThemeScript = (stored: string | null, prefersLight = true) => {
    const dataset: Record<string, string> = {};
    const meta = { content: "#3d1a78", setAttribute: (_k: string, v: string) => { meta.content = v; } };
    const doc = {
      documentElement: { dataset },
      querySelector: (sel: string) => (sel.includes("theme-color") ? meta : null),
    };
    const localStorage = { getItem: () => stored };
    const matchMedia = () => ({ matches: prefersLight });
    new Function("document", "localStorage", "matchMedia", themeScript)(doc, localStorage, matchMedia);
    return { theme: dataset.theme, meta: meta.content };
  };

  it("defaults to dark when nothing is saved, even when the OS prefers light", () => {
    expect(runThemeScript(null, true)).toEqual({ theme: "dark", meta: "#3d1a78" });
    expect(runThemeScript("bogus", true)).toEqual({ theme: "dark", meta: "#3d1a78" });
  });

  it("honors explicit light, dark, and system (removing data-theme for system)", () => {
    expect(runThemeScript("light", false)).toEqual({ theme: "light", meta: "#f5f6f8" });
    expect(runThemeScript("dark", true)).toEqual({ theme: "dark", meta: "#3d1a78" });
    expect(runThemeScript("system", true)).toEqual({ theme: undefined, meta: "#f5f6f8" });
    expect(runThemeScript("system", false)).toEqual({ theme: undefined, meta: "#3d1a78" });
  });

  it("SSR html defaults to data-theme=dark and dark themeColor so there is no light flash", () => {
    const layout = read("app/layout.tsx");
    expect(layout).toContain('data-theme="dark"');
    expect(layout).toContain('themeColor: "#3d1a78"');
  });

  it("pre-paint script applies lg/xl data-text-size and omits normal/invalid values", async () => {
    const runTextSize = (saved: string | null) => {
      const dataset: Record<string, string> = { textSize: "xl" };
      const doc = { documentElement: { dataset }, querySelector: () => null };
      const localStorage = { getItem: (k: string) => (k === "talos.textSize" ? saved : null) };
      new Function("document", "localStorage", "matchMedia", themeScript)(doc, localStorage, () => ({ matches: false }));
      return dataset.textSize;
    };
    expect(runTextSize("lg")).toBe("lg");
    expect(runTextSize("xl")).toBe("xl");
    expect(runTextSize("normal")).toBeUndefined();
    expect(runTextSize("bogus")).toBeUndefined();
    expect(runTextSize(null)).toBeUndefined();

    const { default: AppearancePage } = await import("@/app/settings/appearance/page");
    const html = render(createElement(AppearancePage));
    expect(html).toContain("Normal");
    expect(html).toContain("Large");
    expect(html).toContain("Extra Large");

    const css = read("app/globals.css");
    expect(css).toContain('html[data-text-size="lg"]');
    expect(css).toContain("112.5%");
    expect(css).toContain('html[data-text-size="xl"]');
    expect(css).toContain("125%");
    expect(css).toContain("--t-md: 1rem;");
    // Grows with the setting; past the tab's width (largeText.test.ts) it stops.
    expect(css).toMatch(/\.tab-label\s*\{[^}]*font-size:\s*min\(var\(--t-xs\),[^;]*\);/);
  });
});

describe("5, 6, 7. Honest Tabs list, Long Term always on, Chess archivable & starts archived", () => {
  it("Settings > Tabs and its 'N shown · N hidden' count list only tabs a non-owner can actually have", () => {
    state.owner = false;
    state.archived = new Set(["chess", "talos", "learning", "behavioral"]);
    const visible = visibleTabSections(false).flatMap((s) => s.keys);
    for (const k of OWNER_ONLY_TABS) expect(visible).not.toContain(k);
    expect(visible).not.toContain("longterm");
    expect(visible).toContain("chess");

    const settingsHtml = render(createElement(SettingsPage));
    expect(settingsHtml).toContain(`${visible.length - 1} shown · 1 hidden`);

    const tabsHtml = render(createElement(TabsSettingsPage));
    expect(tabsHtml.match(/role="switch"/g)).toHaveLength(visible.length);
    expect(tabsHtml).not.toContain('aria-label="Seasons on"');
    expect(tabsHtml).not.toContain("Talos Improvements");
    expect(tabsHtml).not.toContain("Learning");
    expect(tabsHtml).not.toContain("Behavioral Mocks");
    expect(tabsHtml).toContain('aria-label="Chess on"');
  });

  it("Long Term cannot be archived anywhere", () => {
    expect(ARCHIVABLE.some((t) => (t.key as string) === "longterm")).toBe(false);
    expect(TAB_SECTIONS.flatMap((s) => s.keys as string[])).not.toContain("longterm");
    expect(CHAT_TABS.some((t) => (t.key as string) === "longterm")).toBe(false);
    expect(longtermExport.archive).toBeUndefined();

    const longTermHtml = render(createElement(LongTermScreen));
    expect(longTermHtml).not.toContain("Archive Seasons");

    const obTabsHtml = render(createElement(TrackerPicker, { isOn: () => false, onToggle: () => {}, disabled: false }));
    expect(obTabsHtml).toContain("Seasons");
    expect(obTabsHtml).toContain("Always on");
  });

  it("Chess is archivable, out of chat chips, and starts archived in provision_user", () => {
    expect(ARCHIVABLE.some((t) => t.key === "chess")).toBe(true);
    expect(TAB_SECTIONS.flatMap((s) => s.keys)).toContain("chess");
    expect(CHAT_TABS.some((t) => (t.key as string) === "chess")).toBe(false);
    expect(chessExport.archive).toBe("chess");
    expect(shownExports(new Set(), false).some((e) => e.key === "chess")).toBe(true);

    const migration = read("supabase/migrations/20261213210000_settings_simple.sql");
    expect(migration).toContain("insert into public.settings (user_id, archived_tabs) values (p_user, array['chess']) on conflict do nothing;");
    expect(migration).toContain("'google', 'plaid', 'portfolio', 'custom_tools'");
    expect(migration).toContain("array_remove(archived_tabs, 'longterm')");
  });

  it("Weight and Nutrition are archivable, Long Term stays always on, and Journals lists Personal only", () => {
    expect(ARCHIVABLE.some((t) => t.key === "weight")).toBe(true);
    expect(ARCHIVABLE.some((t) => t.key === "nutrition")).toBe(true);
    expect(TAB_SECTIONS.find((s) => s.title === "Journals")?.keys).toEqual(["personal"]);

    const tabsHtml = render(createElement(TabsSettingsPage));
    expect(tabsHtml).toContain('aria-label="Weight on"');
    expect(tabsHtml).toContain('aria-label="Nutrition on"');
    expect(tabsHtml).toContain('aria-label="Journals on"');
    expect(tabsHtml).not.toContain("Work Journal");
    expect(tabsHtml).not.toContain(">Content<");

    const obTabsHtml = render(createElement(TrackerPicker, { isOn: () => false, onToggle: () => {}, disabled: false }));
    expect(obTabsHtml).toContain('aria-label="Weight on"');
    expect(obTabsHtml).toContain('aria-label="Nutrition on"');
    expect(obTabsHtml.match(/Always on/g)).toHaveLength(1);
    expect(obTabsHtml).not.toContain("Work Journal");
  });
});
