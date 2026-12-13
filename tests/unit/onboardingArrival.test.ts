// Start using Talos saves done, then the TALOS page plays its entrance once: the flag is set
// only after the save, read once, and absent on an ordinary visit. A failed save sets nothing.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const setStep = vi.hoisted(() => vi.fn(async (_: string) => {}));
vi.mock("@/lib/onboarding/onboardingStore", () => ({ onboardingStore: { setStep, setStartedOn: async () => {} } }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: {}, rpc: () => new Promise(() => {}) }) }));
const state = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("@/lib/onboarding/useOnboardingState", () => ({ useOnboardingState: () => ({ state: state.current, refresh: async () => state.current }) }));
const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, push() {} }) }));
// The QR screen hands its onDone out, so the test can press Start using Talos.
const phoneDone = vi.hoisted(() => ({ current: null as null | (() => Promise<void>) }));
vi.mock("@/components/onboarding/PhoneStep", () => ({
  PhoneStep: ({ onDone }: { onDone: () => Promise<void> }) => {
    phoneDone.current = onDone;
    return createElement("i", null, "PhoneStep");
  },
}));
for (const step of ["IntentStep", "SeasonStep", "TabsStep", "TargetsStep", "FirstLogStep", "NotificationsStep", "FinishOnLaptopStep"]) {
  vi.doMock(`@/components/onboarding/${step}`, () => ({ [step]: () => createElement("i", null, step) }));
}

import { markArrival } from "@/lib/onboarding/markArrival";
import { takeArrival } from "@/lib/onboarding/takeArrival";

const memoryStorage = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), size: () => m.size };
};

describe("the arrival flag", () => {
  it("is absent on an ordinary visit", () => {
    expect(takeArrival(memoryStorage())).toBe(false);
  });
  it("plays once after it's set, then not again", () => {
    const s = memoryStorage();
    markArrival(s);
    expect(takeArrival(s)).toBe(true);
    expect(takeArrival(s)).toBe(false);
  });
  it("counts as absent when storage is blocked, rather than throwing", () => {
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem() {} };
    expect(() => markArrival(blocked)).not.toThrow();
    expect(takeArrival(blocked)).toBe(false);
  });
});

describe("Start using Talos", () => {
  afterEach(() => vi.unstubAllGlobals());

  const press = async () => {
    const storage = memoryStorage();
    vi.stubGlobal("sessionStorage", storage);
    vi.stubGlobal("matchMedia", () => ({ matches: true })); // reduced motion: no wait
    vi.stubGlobal("window", { scrollTo() {} });
    const { OnboardingFlow } = await import("@/components/onboarding/OnboardingFlow");
    state.current = { step: "finish", path: null, firstLogAt: "2026-12-12T10:00:00Z", tabs: [], banner: "unseen", intents: ["job"], startedOn: "2026-12-12" };
    renderToStaticMarkup(createElement(OnboardingFlow, { initialKind: "computer" }));
    setStep.mockClear();
    replace.mockClear();
    await phoneDone.current!();
    return storage;
  };

  it("saves done, then goes to TALOS with the entrance asked for", async () => {
    const storage = await press();
    expect(setStep).toHaveBeenCalledWith("done");
    expect(replace).toHaveBeenCalledWith("/tabs");
    expect(takeArrival(storage)).toBe(true);
  });
  it("asks for no entrance and goes nowhere when saving done fails", async () => {
    setStep.mockRejectedValueOnce(new Error("offline"));
    const storage = await press();
    expect(replace).not.toHaveBeenCalled();
    expect(storage.size()).toBe(0);
  });
});
