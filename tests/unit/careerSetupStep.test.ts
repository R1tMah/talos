// @vitest-environment happy-dom
// Onboarding's Career setup in the owner's preview: it opens from Start at, its answers reach the
// dashboard step, Skip keeps the default, and nothing is written anywhere.
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Every Supabase call, even a read, is recorded, so a stray write shows.
const calls = vi.hoisted(() => ({ list: [] as string[] }));
vi.mock("@/utils/supabase/client", () => {
  const chain = (path: string): unknown => new Proxy(() => {}, {
    get: (_, k) => (k === "then" ? undefined : chain(`${path}.${String(k)}`)),
    apply: () => (calls.list.push(path), Promise.resolve({ data: { status: "saved" }, error: null })),
  });
  return { createClient: () => chain("supabase") };
});
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => false }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace() {}, push() {} }) }));
const dash = vi.hoisted(() => ({ props: null as null | Record<string, unknown> }));
const done = vi.hoisted(() => ({ current: null as null | (() => unknown) }));
for (const step of ["SeasonIntro", "SeasonStep", "DashboardStep"]) {
  vi.doMock(`@/components/onboarding/${step}`, () => ({
    [step]: (props: Record<string, unknown> & { onDone: () => unknown }) => {
      done.current = props.onDone;
      if (step === "DashboardStep") dash.props = props;
      return createElement("i", null, step);
    },
  }));
}

import { DEFAULT_CAREER_SETUP } from "@/lib/careerSetup/DEFAULT_CAREER_SETUP";
import { memoryOnboardingStore } from "@/lib/onboarding/memoryOnboardingStore";
import { OnboardingActionsContext } from "@/lib/onboarding/OnboardingActionsContext";
import { previewOnboardingActions } from "@/lib/onboarding/previewOnboardingActions";
import { previewStartState } from "@/lib/onboarding/previewStartState";

let root: Root;
const start = async () => {
  // Imported here, after the screens it shows are mocked.
  const { OnboardingFlow } = await import("@/components/onboarding/OnboardingFlow");
  const store = memoryOnboardingStore(previewStartState("career", "phone"));
  const actions = previewOnboardingActions(store, async () => "off");
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(createElement(OnboardingActionsContext.Provider, { value: actions }, createElement(OnboardingFlow, { initialKind: "phone", initialScreen: "career" }))));
  return store;
};
const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.startsWith(text))!;
const click = (text: string) => act(async () => button(text).click());
// Past the season screens, to the dashboard step.
const toDashboard = async () => {
  for (let i = 0; i < 2; i++) await act(async () => void (await done.current!()));
  expect(document.body.textContent).toContain("DashboardStep");
};

beforeEach(() => {
  calls.list.length = 0;
  dash.props = null;
  window.scrollTo = () => {};
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
});

describe("the Career setup step", () => {
  it("opens on a general search with Applications and Callbacks, and no technical prep offered", async () => {
    await start();
    expect(document.body.textContent).toContain("Set up your job search");
    expect(button("General job search").getAttribute("aria-checked")).toBe("true");
    expect(button("Callbacks and interviews").getAttribute("aria-checked")).toBe("true");
    expect(button("Preparation").getAttribute("aria-checked")).toBe("false");
    expect(document.body.textContent).not.toContain("LeetCode");
  });

  it("software engineering reaches the dashboard step with the specialist trackers, and writes nothing", async () => {
    const store = await start();
    await click("Software engineering");
    expect(button("LeetCode").getAttribute("aria-checked")).toBe("true");
    // Behavioral is the owner's.
    expect(document.body.textContent).not.toContain("Behavioral");
    await click("Preparation");
    await click("Continue");
    await toDashboard();
    expect(dash.props?.career).toEqual({ track: "swe", modules: ["applications", "callbacks", "leetcode", "sysdesign", "aiassisted", "prep"] });
    expect((await store.getState()).tabs).toEqual([]);
    expect(calls.list).toEqual([]);
  });

  it("Skip reaches the dashboard step on the default", async () => {
    await start();
    await click("Software engineering");
    await click("Skip");
    await toDashboard();
    expect(dash.props?.career).toEqual(DEFAULT_CAREER_SETUP);
    expect(calls.list).toEqual([]);
  });
});
