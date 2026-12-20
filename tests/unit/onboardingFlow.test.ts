// OnboardingFlow's frame: which step screen each device gets, and Sign out on every signed-in
// step, doing what Settings > Account does (this device only, then /login).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const signOut = vi.hoisted(() => vi.fn(async (_: unknown) => ({ error: null })));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: { signOut }, rpc: () => new Promise(() => {}) }) }));
// Nutrition saved as on, so the health setup is in the order these tests count.
const state = vi.hoisted(() => ({ current: { step: "season", path: null, firstLogAt: null, tabs: ["nutrition"], banner: "unseen", intents: [], health: { status: "not_started", screen: null, focus: [], direction: null, pace: null } } as Record<string, unknown> }));
vi.mock("@/lib/onboarding/useOnboardingState", () => ({ useOnboardingState: () => ({ state: state.current, refresh: async () => state.current, refreshWith: async (apply?: () => void) => (apply?.(), state.current) }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace() {}, push() {} }) }));
// The steps themselves read data on mount; only the frame around them matters here.
// Each stands in as its own name, so the render shows which screen came up.
const seasonProps = vi.hoisted(() => ({ current: null as null | { draft?: unknown; onDraft?: unknown } }));
vi.doMock("@/components/onboarding/SeasonStep", () => ({
  SeasonStep: (p: { draft?: unknown; onDraft?: unknown }) => {
    seasonProps.current = p;
    return createElement("i", null, "SeasonStep");
  },
}));
for (const step of ["IntentStep", "SeasonIntro", "DashboardStep", "NotificationsStep", "FinishOnLaptopStep", "PhoneStep"]) {
  vi.doMock(`@/components/onboarding/${step}`, () => ({ [step]: () => createElement("i", null, step) }));
}

import { signOutHere } from "@/lib/account/signOutHere";
import { screenStep } from "@/lib/onboarding/screenStep";

beforeEach(() => signOut.mockClear());

const render = async (step: string, kind: "phone" | "computer", firstLogAt: string | null = null, intents: string[] = []) => {
  const { OnboardingFlow } = await import("@/components/onboarding/OnboardingFlow");
  state.current = { ...state.current, step, firstLogAt, intents };
  return renderToStaticMarkup(createElement(OnboardingFlow, { initialKind: kind }));
};
const renderAt = async (screen: "season", kind: "phone" | "computer") => {
  const { OnboardingFlow } = await import("@/components/onboarding/OnboardingFlow");
  state.current = { ...state.current, step: screenStep(screen), firstLogAt: null, intents: [] };
  return renderToStaticMarkup(createElement(OnboardingFlow, { initialKind: kind, initialScreen: screen }));
};

describe("which screen each device gets", () => {
  it("a phone turns on notifications at step 6 and finishes on laptop extras at step 7", async () => {
    const n = await render("notifications", "phone");
    expect(n).toContain("<i>NotificationsStep</i>");
    expect(n).toContain('aria-label="Step 6 of 7"');
    const l = await render("finish", "phone");
    expect(l).toContain("<i>FinishOnLaptopStep</i>");
    expect(l).toContain('aria-label="Step 7 of 7"');
  });
  it("a computer finishes on laptop tools at step 6 of 6", async () => {
    const p = await render("finish", "computer");
    expect(p).toContain("<i>PhoneStep</i>");
    expect(p).toContain('aria-label="Step 6 of 6"');
  });
  it("opens on What brings you here? for a new user, with no Back, on both kinds of device", async () => {
    for (const kind of ["phone", "computer"] as const) {
      const html = await render("intent", kind);
      expect(html).toContain("<i>IntentStep</i>");
      expect(html).toContain(`aria-label="Step 1 of ${kind === "phone" ? 7 : 6}"`);
      expect(html).not.toContain("ob-back");
    }
  });
  it("resumes a stored season step on Let's make a season, with Back and Skip, on both kinds of device", async () => {
    for (const kind of ["phone", "computer"] as const) {
      const html = await render("season", kind);
      expect(html).toContain("<i>SeasonIntro</i>");
      expect(html).not.toContain("<i>SeasonStep</i>");
      expect(html).not.toContain("TALOS</span>");
      expect(html).toContain(">Skip for now</button>");
      expect(html).toContain("ob-back");
      expect(html).toContain('aria-label="Step 2 of');
    }
  });
  it("gives the season form Back and Skip for now, and the draft the flow holds", async () => {
    for (const kind of ["phone", "computer"] as const) {
      const html = await renderAt("season", kind);
      expect(html).toContain("<i>SeasonStep</i>");
      expect(html).toContain("ob-back");
      expect(html).toContain(">Skip for now</button>");
      expect(html).toContain('aria-label="Step 3 of');
      expect(seasonProps.current?.draft).toMatchObject({ name: "", ends: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), mode: "free", freeText: "" });
      expect(typeof seasonProps.current?.onDraft).toBe("function");
    }
  });
  it("sends an old-order computer row at notifications to the computer setup screen", async () => {
    const html = await render("notifications", "computer");
    expect(html).toContain("<i>PhoneStep</i>");
  });
});

describe("onboarding Sign out", () => {
  it("is on every signed-in step but the season's, which have Skip for now there instead, on both kinds of device", async () => {
    for (const kind of ["phone", "computer"] as const) {
      expect(await render("season", kind)).not.toContain(">Sign out</button>");
      for (const step of ["intent", "tabs", "notifications", "finish"]) {
        expect(await render(step, kind), `${kind} ${step}`).toContain(">Sign out</button>");
      }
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
