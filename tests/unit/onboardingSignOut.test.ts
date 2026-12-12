// Sign out on the onboarding screens: shown on every signed-in step, and it does what
// Settings > Account does (this device only, then /login).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const signOut = vi.hoisted(() => vi.fn(async (_: unknown) => ({ error: null })));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: { signOut }, rpc: () => new Promise(() => {}) }) }));
const state = vi.hoisted(() => ({ current: { step: "season", path: null, firstLogAt: null, tabs: [], banner: "unseen" } as Record<string, unknown> }));
vi.mock("@/lib/onboarding/useOnboardingState", () => ({ useOnboardingState: () => ({ state: state.current, refresh: async () => state.current }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace() {}, push() {} }) }));
// The steps themselves read data on mount; only the frame around them matters here.
for (const step of ["SeasonStep", "TabsStep", "TargetsStep", "FirstLogStep", "NotificationsStep"]) {
  vi.doMock(`@/components/onboarding/${step}`, () => ({ [step]: () => null }));
}

import { signOutHere } from "@/lib/account/signOutHere";

beforeEach(() => signOut.mockClear());

describe("onboarding Sign out", () => {
  it("is on every signed-in step", async () => {
    const { OnboardingFlow } = await import("@/components/onboarding/OnboardingFlow");
    for (const step of ["season", "tabs", "first_log", "notifications"]) {
      state.current = { ...state.current, step };
      expect(renderToStaticMarkup(createElement(OnboardingFlow)), step).toContain(">Sign out</button>");
    }
  });

  it("signs out this device only, then goes to /login", async () => {
    const replace = vi.fn();
    vi.stubGlobal("window", { location: { replace } });
    await signOutHere();
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(replace).toHaveBeenCalledWith("/login");
    vi.unstubAllGlobals();
  });

  it("still goes to /login when the sign-out call fails", async () => {
    signOut.mockRejectedValueOnce(new Error("offline"));
    const replace = vi.fn();
    vi.stubGlobal("window", { location: { replace } });
    await signOutHere();
    expect(replace).toHaveBeenCalledWith("/login");
    vi.unstubAllGlobals();
  });
});
