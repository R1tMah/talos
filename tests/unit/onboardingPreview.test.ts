// The owner's onboarding preview: owner-only, starts where asked, and writes nothing.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Every way a screen could write: the Supabase client (any call, even a read, is recorded so a
// stray one shows), settings, push, and fetch.
const calls = vi.hoisted(() => ({ list: [] as string[] }));
const note = (what: string) => {
  calls.list.push(what);
  return Promise.resolve({ data: { status: "saved" }, error: null });
};
const chain = (path: string): unknown => new Proxy(() => {}, { get: (_, k) => (k === "then" ? undefined : chain(`${path}.${String(k)}`)), apply: () => note(path) });
vi.mock("@/utils/supabase/client", () => ({ createClient: () => chain("supabase") }));
vi.mock("@/lib/settingsData", () => ({
  settingsApi: { setTargets: (...a: unknown[]) => note(`settings.setTargets(${a})`), update: (...a: unknown[]) => note(`settings.update(${JSON.stringify(a)})`) },
  useSettings: () => ({ data: null }),
}));
vi.mock("@/lib/subscribePush", () => ({ subscribePush: () => note("subscribePush").then(() => "subscribed") }));
vi.mock("@/lib/readPushDevice", () => ({ readPushDevice: async () => ({ state: "off", sub: null }) }));
vi.mock("@/lib/undo", () => ({ dataChanged: () => {}, announceWrite: () => {}, useDataChanged: () => {} }));
const fetchSpy = vi.fn((url: unknown, init?: { method?: string }) => note(`fetch ${init?.method ?? "GET"} ${url}`).then(() => ({ ok: true, json: async () => ({}) })));
vi.stubGlobal("fetch", fetchSpy);

const owner = vi.hoisted(() => ({ current: true as boolean | null }));
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => owner.current }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace() {}, push() {} }) }));
const state = vi.hoisted(() => ({ current: {} as unknown }));
vi.mock("@/lib/onboarding/useOnboardingState", () => ({ useOnboardingState: () => ({ state: state.current, refresh: async () => state.current, refreshWith: async (apply?: () => void) => (apply?.(), state.current) }) }));
vi.doMock("@/components/health/HealthBranch", () => ({ HealthBranch: () => createElement("i", null, "HealthBranch") }));
for (const step of ["IntentStep", "SeasonIntro", "SeasonStep", "DashboardStep", "NotificationsStep", "FinishOnLaptopStep", "PhoneStep"]) {
  vi.doMock(`@/components/onboarding/${step}`, () => ({ [step]: () => createElement("i", null, step) }));
}

import { memoryOnboardingStore } from "@/lib/onboarding/memoryOnboardingStore";
import { nextScreen } from "@/lib/onboarding/nextScreen";
import { onboardingPicks } from "@/lib/onboarding/onboardingPicks";
import { OnboardingActionsContext } from "@/lib/onboarding/OnboardingActionsContext";
import { onboardingScreens } from "@/lib/onboarding/onboardingScreens";
import { previewOnboardingActions } from "@/lib/onboarding/previewOnboardingActions";
import { previewStartState } from "@/lib/onboarding/previewStartState";
import { realOnboardingActions } from "@/lib/onboarding/realOnboardingActions";
import { saveIntents } from "@/lib/onboarding/saveIntents";
import { saveSeason } from "@/lib/onboarding/saveSeason";
import { screenStep } from "@/lib/onboarding/screenStep";
import type { DeviceKind, OnboardingStore } from "@/lib/onboarding/types";

beforeEach(() => {
  calls.list.length = 0;
  owner.current = true;
});

describe("the preview route is the owner's", () => {
  it("shows the bar and the flow to the owner", async () => {
    const { OnboardingPreview } = await import("@/components/onboarding/OnboardingPreview");
    state.current = previewStartState("intent", "phone");
    const html = renderToStaticMarkup(createElement(OnboardingPreview));
    expect(html).toContain("Preview — nothing is saved");
    // Appearance and text size live on the welcome screen only, not on the steps.
    expect(html).not.toContain("ob-text-size");
    expect(html).toContain("Start at");
    expect(html).toContain("Restart");
  });
  it("shows anyone else nothing but a skeleton, and not the bar, while it sends them home", async () => {
    const { OnboardingPreview } = await import("@/components/onboarding/OnboardingPreview");
    for (const who of [false, null]) {
      owner.current = who;
      const html = renderToStaticMarkup(createElement(OnboardingPreview));
      expect(html).not.toContain("Preview");
      expect(html).not.toContain("Restart");
    }
  });
  it("is a Settings > Talos row only for the owner", () => {
    const src = readFileSync("app/settings/app/page.tsx", "utf8");
    expect(src).toMatch(/FLAGS\.onboarding && owner && <SettingsRow label="Preview onboarding" href="\/onboarding\/preview" \/>/);
  });
});

describe("Start at lands on the chosen screen", () => {
  const render = async (screen: string, kind: DeviceKind) => {
    const { OnboardingFlow } = await import("@/components/onboarding/OnboardingFlow");
    const s = screen as Parameters<typeof previewStartState>[0];
    state.current = previewStartState(s, kind);
    const actions = previewOnboardingActions(memoryOnboardingStore(previewStartState(s, kind)), async () => "off");
    return renderToStaticMarkup(
      createElement(OnboardingActionsContext.Provider, { value: actions }, createElement(OnboardingFlow, { initialKind: kind, initialScreen: s })),
    );
  };
  const STEP: Record<string, string> = {
    intent: "IntentStep", season_intro: "SeasonIntro", season: "SeasonStep", tabs: "DashboardStep", health: "HealthBranch", notifications: "NotificationsStep",
    laptop: "FinishOnLaptopStep", phone: "PhoneStep",
  };
  for (const kind of ["phone", "computer"] as const) {
    it(`every ${kind} screen opens as itself`, async () => {
      for (const screen of onboardingScreens(kind, ["nutrition"])) {
        const html = await render(screen, kind);
        expect(html).toContain(`<i>${STEP[screen]}</i>`);
        // Nothing here signs the owner out.
        expect(html).not.toContain("Sign out");
      }
    });
  }
});

describe("a full preview run writes nothing", () => {
  // Every store method, so a new one can't slip past.
  const everyStoreCall = async (store: OnboardingStore) => {
    await store.getState();
    await store.setPath("chat");
    await store.setTabs(["runs"]);
    await store.logEvent("tabs_set", { tabs: [] });
    expect(await store.checkInvite("a@b.c")).toBe("invited");
    await store.saveNudge(21);
    await store.hasFirstEntry(new Date(0).toISOString());
    await store.setBanner("shown");
    await store.setStartedOn("phone");
    await store.tickChecklist(["home_screen"]);
    await store.dismissChecklist(true);
    await store.dismissSeasonBanner(true);
    await store.saveHealth({ status: "skipped", screen: null });
  };

  for (const kind of ["phone", "computer"] as const) {
    it(`on a ${kind}, through every screen, touches no database, settings, push or email`, async () => {
      const store = memoryOnboardingStore(previewStartState("intent", kind));
      const actions = previewOnboardingActions(store, async () => "off");
      let screen = onboardingScreens(kind, [])[0];
      const seen: string[] = [];
      for (;;) {
        seen.push(screen);
        if (screen === "intent") expect(await saveIntents(["shape"], "", store)).toBe("saved");
        if (screen === "tabs") {
          // The editor's Done would write save_dashboard_layout; the preview drops the draft instead.
          const dash = { done: vi.fn(async () => true), cancel: vi.fn() };
          expect(await actions.saveDashboard(dash as never)).toBe(true);
          expect(dash.done).not.toHaveBeenCalled();
          expect(dash.cancel).toHaveBeenCalled();
        }
        if (screen === "season") {
          const first = await saveSeason(actions.seasons, null, { name: "Spring", plan: "", starts: "2026-12-18", ends: null });
          expect(first).toMatchObject({ status: "saved", added: true });
          const [saved] = (await actions.loadSeasons())!;
          expect(saved).toMatchObject({ name: "Spring", plan: "", startsOn: "2026-12-18", endsOn: null });
          expect(await saveSeason(actions.seasons, saved, { name: "Spring", plan: "Run", starts: "2026-12-01", ends: "2027-03-01" })).toMatchObject({ added: false });
          expect((await actions.loadSeasons())!).toMatchObject([{ plan: "Run", startsOn: "2026-12-01", endsOn: "2027-03-01" }]);
        }
        if (screen === "health") {
          await store.saveHealth({ status: "in_progress", screen: "focus" });
          await store.saveHealth({ focus: ["weight", "nutrition"], direction: "observe", pace: null, screen: "nutrition_targets" });
          expect(await actions.setTargets(2200, 150)).toEqual({ status: "saved" });
          await store.saveHealth({ status: "done", screen: null });
          expect((await store.getState()).health).toEqual({ status: "done", screen: null, focus: ["weight", "nutrition"], direction: "observe", pace: null });
        }
        if (screen === "notifications") {
          expect(await actions.readPushDevice()).toBe("off");
          expect(await actions.enablePush()).toBe("subscribed");
          expect(await actions.readPushDevice()).toBe("on"); // the fake Allow
          await store.saveNudge(21);
        }
        if (screen === "laptop") expect(await actions.emailLink()).toEqual({ ok: true });
        await actions.setTimezone("America/Chicago");
        const next = nextScreen(screen, kind, onboardingPicks(await store.getState(), null));
        await store.setStep(next === "done" ? "done" : screenStep(next));
        if (next === "done") break;
        screen = next;
      }
      await everyStoreCall(store);
      expect(seen).toEqual(onboardingScreens(kind, ["nutrition"]));
      expect(calls.list).toEqual([]);
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  }

  it("the spies do catch the real actions (a guard that can't fail proves nothing)", async () => {
    await realOnboardingActions.setTargets(2200, 150);
    await realOnboardingActions.setTimezone("America/Chicago");
    await realOnboardingActions.enablePush();
    await realOnboardingActions.emailLink();
    await realOnboardingActions.store.setStep("done");
    await realOnboardingActions.seasons.add("Spring", "", null, null);
    await realOnboardingActions.store.saveHealth({ status: "later" });
    expect(calls.list.length).toBeGreaterThanOrEqual(7);
    expect(calls.list).toContain("supabase.rpc");
    expect(calls.list.filter((c) => c.startsWith("supabase")).length).toBeGreaterThan(0);
  });

  it("the real dashboard save is the editor's Done", async () => {
    const dash = { done: vi.fn(async () => true), cancel: vi.fn() };
    expect(await realOnboardingActions.saveDashboard(dash as never)).toBe(true);
    expect(dash.done).toHaveBeenCalled();
    expect(dash.cancel).not.toHaveBeenCalled();
  });

  it("the preview and real actions have the same methods", () => {
    const fake = previewOnboardingActions(memoryOnboardingStore(previewStartState("intent", "phone")), async () => "off");
    expect(Object.keys(fake).sort()).toEqual(Object.keys(realOnboardingActions).sort());
  });

  it("the preview's memory store has every method of the real one", () => {
    const real = Object.keys(realOnboardingActions.store).sort();
    expect(Object.keys(memoryOnboardingStore(previewStartState("intent", "phone"))).sort()).toEqual(real);
  });

  it("no screen reaches a write except through the actions", () => {
    const files = [
      "IntentStep", "SeasonIntro", "SeasonStep", "OnboardingSeason", "DashboardStep", "NotificationsStep", "FinishOnLaptopStep", "PhoneStep", "OnboardingFlow",
    ].map((f) => `components/onboarding/${f}.tsx`);
    files.push(...["HealthBranch", "KeptTargetsNote", "WeightDirectionPanel", "NutritionTargetsPanel", "SuggestedTargets"].map((f) => `components/health/${f}.tsx`));
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      expect(src, f).not.toMatch(/onboardingStore|settingsApi|subscribePush|saveStartingTabs|applyStartingTabs|createClient|seasonsApi|lib\/seasonsData"|method: "(POST|PUT|PATCH|DELETE)"/);
    }
    expect(readFileSync("lib/onboarding/useChecklistFacts.ts", "utf8")).not.toMatch(/onboardingStore|\.rpc\(|\.insert\(|\.update\(/);
  });
});
