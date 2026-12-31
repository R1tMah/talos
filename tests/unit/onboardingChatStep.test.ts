// Onboarding ends directly on "You're all set!" -> Chat (/), with no Chat setup banner.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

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
