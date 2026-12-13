// OnboardingFlow's frame: which step screen each device gets, and Sign out on every signed-in
// step, doing what Settings > Account does (this device only, then /login).
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const signOut = vi.hoisted(() => vi.fn(async (_: unknown) => ({ error: null })));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: { signOut }, rpc: () => new Promise(() => {}) }) }));
const state = vi.hoisted(() => ({ current: { step: "season", path: null, firstLogAt: null, tabs: [], banner: "unseen", intents: [] } as Record<string, unknown> }));
vi.mock("@/lib/onboarding/useOnboardingState", () => ({ useOnboardingState: () => ({ state: state.current, refresh: async () => state.current }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace() {}, push() {} }) }));
// The steps themselves read data on mount; only the frame around them matters here.
// Each stands in as its own name, so the render shows which screen came up.
for (const step of ["IntentStep", "SeasonStep", "TabsStep", "TargetsStep", "FirstLogStep", "NotificationsStep", "FinishOnLaptopStep", "PhoneStep"]) {
  vi.doMock(`@/components/onboarding/${step}`, () => ({ [step]: () => createElement("i", null, step) }));
}

import { signOutHere } from "@/lib/account/signOutHere";

beforeEach(() => signOut.mockClear());

const render = async (step: string, kind: "phone" | "computer", firstLogAt: string | null = null, intents: string[] = []) => {
  const { OnboardingFlow } = await import("@/components/onboarding/OnboardingFlow");
  state.current = { ...state.current, step, firstLogAt, intents };
  return renderToStaticMarkup(createElement(OnboardingFlow, { initialKind: kind }));
};

describe("which screen each device gets", () => {
  it("a phone turns on notifications at step 4, before the first log at 5", async () => {
    const n = await render("notifications", "phone");
    expect(n).toContain("<i>NotificationsStep</i>");
    expect(n).toContain('aria-label="Step 4 of 6"');
    const f = await render("first_log", "phone");
    expect(f).toContain("<i>FirstLogStep</i>");
    expect(f).toContain('aria-label="Step 5 of 6"');
  });
  it("a computer logs first at step 4 of 5", async () => {
    const html = await render("first_log", "computer");
    expect(html).toContain("<i>FirstLogStep</i>");
    expect(html).toContain('aria-label="Step 4 of 5"');
  });
  it("ends with Finish on your laptop on a phone, and the QR screen on a computer", async () => {
    const p = await render("finish", "phone", "2026-12-13T10:00:00Z");
    expect(p).toContain("<i>FinishOnLaptopStep</i>");
    expect(p).toContain('aria-label="Step 6 of 6"');
    const c = await render("finish", "computer", "2026-12-13T10:00:00Z");
    expect(c).toContain("<i>PhoneStep</i>");
    expect(c).toContain('aria-label="Step 5 of 5"');
  });
  it("opens on What brings you here? for a new user, with no Back, on both kinds of device", async () => {
    for (const kind of ["phone", "computer"] as const) {
      const html = await render("intent", kind);
      expect(html).toContain("<i>IntentStep</i>");
      expect(html).toContain(`aria-label="Step 1 of ${kind === "phone" ? 6 : 5}"`);
      expect(html).not.toContain("ob-back");
    }
  });
  it("routes an in-flight season row straight to tabs, with Back to the answers", async () => {
    const html = await render("season", "computer");
    expect(html).toContain("<i>TabsStep</i>");
    expect(html).not.toContain("SeasonStep");
    expect(html).toContain("ob-back");
  });
  it("sends an old-order computer row at notifications that hasn't logged to the first log", async () => {
    const html = await render("notifications", "computer");
    expect(html).toContain("<i>FirstLogStep</i>");
    expect(html).not.toContain("PhoneStep");
  });
});

describe("onboarding Sign out", () => {
  it("is on every signed-in step, on both kinds of device", async () => {
    for (const kind of ["phone", "computer"] as const) {
      for (const step of ["intent", "season", "tabs", "notifications", "first_log", "finish"]) {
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
