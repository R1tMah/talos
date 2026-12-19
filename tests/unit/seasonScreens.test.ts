// The season back in onboarding, as two screens between Text size and the trackers: where they
// sit for each device, where a stored "season" step resumes, and Skip for now on both.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  setStep: vi.fn(async (_: string) => {}),
  logEvent: vi.fn(async (..._: unknown[]) => {}),
  setStartedOn: async () => {},
}));
vi.mock("@/lib/onboarding/onboardingStore", () => ({ onboardingStore: store }));
const seasonWrites = vi.hoisted(() => ({ add: vi.fn(), update: vi.fn(), setDates: vi.fn() }));
vi.mock("@/lib/seasonsData", () => ({ seasonsApi: seasonWrites, loadSeasons: vi.fn(async () => []) }));
vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({ auth: {}, rpc: () => new Promise(() => {}) }) }));
const state = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock("@/lib/onboarding/useOnboardingState", () => ({ useOnboardingState: () => ({ state: state.current, refresh: async () => state.current, refreshWith: async (apply?: () => void) => (apply?.(), state.current) }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace() {}, push() {} }) }));
// Skip for now hands its handler out, so the test can press it.
const skip = vi.hoisted(() => ({ current: null as null | (() => void) }));
vi.mock("@/components/onboarding/SeasonSkip", () => ({
  SeasonSkip: ({ onSkip }: { onSkip: () => void }) => {
    skip.current = onSkip;
    return createElement("i", null, "SeasonSkip");
  },
}));
for (const step of ["IntentStep", "TextSizeStep", "SeasonIntro", "SeasonStep", "DashboardStep", "TargetsStep", "NotificationsStep", "FinishOnLaptopStep", "PhoneStep"]) {
  vi.doMock(`@/components/onboarding/${step}`, () => ({ [step]: () => createElement("i", null, step) }));
}

import { flowScreen } from "@/lib/onboarding/flowScreen";
import { nextScreen } from "@/lib/onboarding/nextScreen";
import { onboardingScreens } from "@/lib/onboarding/onboardingScreens";
import { previousScreen } from "@/lib/onboarding/previousScreen";
import { resumeStep } from "@/lib/onboarding/resumeStep";

const KINDS = ["phone", "computer"] as const;

beforeEach(() => {
  store.setStep.mockClear();
  store.logEvent.mockClear();
  for (const f of Object.values(seasonWrites)) f.mockClear();
  skip.current = null;
});

describe("the season screens in the order", () => {
  it("come after Text size and before the trackers, intro then form, on both kinds of device, with or without targets", () => {
    for (const kind of KINDS) {
      for (const intents of [["shape" as const], ["job" as const], []]) {
        const screens = onboardingScreens(kind, intents);
        expect(screens.slice(0, 5)).toEqual(["intent", "text_size", "season_intro", "season", "tabs"]);
        expect(nextScreen("text_size", kind, intents)).toBe("season_intro");
        expect(nextScreen("season_intro", kind, intents)).toBe("season");
        expect(nextScreen("season", kind, intents)).toBe("tabs");
      }
    }
  });
  it("go Back form → intro → Text size, and tabs Back to the form, on both kinds of device", () => {
    for (const kind of KINDS) {
      expect(previousScreen("tabs", kind, ["shape"])).toBe("season");
      expect(previousScreen("season", kind, ["shape"])).toBe("season_intro");
      expect(previousScreen("season_intro", kind, ["shape"])).toBe("text_size");
    }
  });
});

describe("a stored season step", () => {
  it("is resumed, no longer sent on to tabs", () => {
    expect(resumeStep("season", false)).toBe("season");
    expect(resumeStep("season", true)).toBe("season");
  });
  it("opens on the intro, and on the form only once this visit has moved on to it", () => {
    for (const kind of KINDS) {
      expect(flowScreen("season", kind, false, null)).toBe("season_intro");
      expect(flowScreen("season", kind, false, null, false, true)).toBe("season");
    }
  });
});

describe("Skip for now", () => {
  const render = async (kind: "phone" | "computer", initialScreen?: "season") => {
    const { OnboardingFlow } = await import("@/components/onboarding/OnboardingFlow");
    state.current = { step: "season", path: null, firstLogAt: null, tabs: [], banner: "unseen", intents: ["job"], startedOn: kind };
    return renderToStaticMarkup(createElement(OnboardingFlow, { initialKind: kind, initialScreen }));
  };

  for (const kind of KINDS) {
    for (const [from, initialScreen] of [["season_intro", undefined], ["season", "season"]] as const) {
      it(`goes from ${from} to tabs on a ${kind}, saving no season and noting the skip`, async () => {
        const scrollTo = vi.fn();
        vi.stubGlobal("window", { scrollTo });
        expect(await render(kind, initialScreen)).toContain("<i>SeasonSkip</i>");
        skip.current!();
        await vi.waitFor(() => expect(scrollTo).toHaveBeenCalled());
        vi.unstubAllGlobals();
        expect(store.setStep).toHaveBeenCalledWith("tabs");
        expect(store.logEvent).toHaveBeenCalledWith("season_skipped", { from });
        for (const f of Object.values(seasonWrites)) expect(f).not.toHaveBeenCalled();
      });
    }
  }
});
