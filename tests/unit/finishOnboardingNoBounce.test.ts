// @vitest-environment happy-dom
// Go to Home saves done and opens /tabs. The gate in the root layout shares the onboarding state,
// and if it still held the step before done, it would send /tabs straight back to /onboarding
// (Home mounting twice, with a skeleton in between): finishing hands everyone the done state.
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

vi.stubEnv("NEXT_PUBLIC_ONBOARDING", "on");
const nav = vi.hoisted(() => ({ path: "/onboarding", replace: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path, useRouter: () => ({ replace: nav.replace, push() {} }) }));
vi.mock("@/lib/ai/useAiOff", () => ({ useAiOff: () => false }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: {}, rpc: () => new Promise(() => {}) }) }));
const saved = vi.hoisted(() => ({ step: "finish" }));
vi.mock("@/lib/onboarding/onboardingStore", () => ({
  onboardingStore: {
    // The reread after leaving never lands within the test: the gate must not need it.
    getState: vi.fn(async () => ({ step: saved.step, path: null, firstLogAt: null, tabs: [], banner: "unseen", intents: ["job"], startedOn: "2026-12-12" })),
    setStep: async (s: string) => void (saved.step = s),
    setStartedOn: async () => {},
    setBanner: async () => {},
    logEvent: async () => {},
  },
}));
const phoneDone = vi.hoisted(() => ({ current: null as null | (() => Promise<void>) }));
vi.mock("@/components/onboarding/PhoneStep", () => ({
  PhoneStep: ({ onDone }: { onDone: () => Promise<void> }) => {
    phoneDone.current = onDone;
    return null;
  },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("lands on Home without the gate sending it back to setup", async () => {
  window.matchMedia = (() => ({ matches: true })) as never; // reduced motion: no fade
  const { OnboardingGate } = await import("@/components/onboarding/OnboardingGate");
  const { OnboardingFlow } = await import("@/components/onboarding/OnboardingFlow");
  const { onboardingStore } = await import("@/lib/onboarding/onboardingStore");
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  const page = (flow: boolean) => createElement("div", null, createElement(OnboardingGate), flow && createElement(OnboardingFlow, { initialKind: "computer" }));

  await act(async () => root.render(page(true)));
  expect(phoneDone.current).not.toBeNull();
  vi.mocked(onboardingStore.getState).mockImplementation(() => new Promise(() => {}));
  await act(async () => phoneDone.current!());
  expect(nav.replace).toHaveBeenCalledWith("/tabs");

  nav.path = "/tabs";
  await act(async () => root.render(page(false)));
  expect(nav.replace.mock.calls.map((c) => c[0])).not.toContain("/onboarding");
  expect(nav.replace.mock.calls.map((c) => c[0])).not.toContain("/");
  await act(async () => root.unmount());
});
