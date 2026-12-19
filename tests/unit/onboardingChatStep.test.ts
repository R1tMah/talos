// Onboarding ends directly on "You're all set!" -> Chat (/), with no Chat setup banner.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { stepLabel } from "@/lib/onboarding/stepLabel";

const state = vi.hoisted(() => ({
  current: {
    step: "first_log",
    path: "chat",
    firstLogAt: null,
    tabs: [],
    banner: "unseen",
    intents: ["shape"],
    intentOther: null,
    startedOn: "phone",
    checklistDone: [],
    checklistDismissed: false,
    seasonBannerDismissed: false,
  },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
vi.mock("@/lib/flags", () => ({ FLAGS: { onboarding: true } }));
vi.mock("@/lib/ai/useAiOff", () => ({ useAiOff: () => false }));
vi.mock("@/lib/onboarding/useOnboardingState", () => ({
  useOnboardingState: () => ({ state: state.current, refresh: async () => state.current, refreshWith: async (apply?: () => void) => (apply?.(), state.current) }),
}));
vi.mock("@/components/onboarding/SetupChecklistCard", () => ({ SetupChecklistCard: () => null }));

import { OnboardingGate } from "@/components/onboarding/OnboardingGate";

// "Get in shape", so the targets screen is in the order.
const SHAPE = ["shape" as const];

describe("stepLabel", () => {
  it("ends setup on the 'You\\'re all set!' screen: 7 of 7 on a phone and 6 of 6 on a computer", () => {
    expect(stepLabel("notifications", "phone", SHAPE)).toBe("Step 6 of 7");
    expect(stepLabel("laptop", "phone", SHAPE)).toBe("Step 7 of 7");
    expect(stepLabel("phone", "computer", SHAPE)).toBe("Step 6 of 6");
  });
});

describe("OnboardingGate on Chat", () => {
  it("shows no setup progress bar or partway banner over Chat", () => {
    for (const step of ["first_log", "done"] as const) {
      state.current = { ...state.current, step };
      const html = renderToStaticMarkup(createElement(OnboardingGate));
      expect(html).not.toContain("ob-chat-step");
      expect(html).not.toContain("log anything below");
      expect(html).not.toContain("partway through setting up Talos");
    }
  });
});
