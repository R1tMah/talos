// The post-first-log Life happens in seasons. banner: visibility rules, no-flash guards,
// onboarding flow skipping season while routing in-flight season rows to tabs, and the
// banner + SeasonStep cancel UI.

import { readFileSync } from "node:fs";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: ReactNode }) => createElement("a", { href, ...rest }, children),
}));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    from: () => ({ select: () => ({ is: () => ({ order: () => new Promise(() => {}) }) }) }),
    rpc: () => new Promise(() => {}),
  }),
}));

import { CurrentSeason } from "@/components/CurrentSeason";
import { SeasonBanner } from "@/components/SeasonBanner";
import { SeasonStep } from "@/components/onboarding/SeasonStep";
import { flowScreen } from "@/lib/onboarding/flowScreen";
import { nextScreen } from "@/lib/onboarding/nextScreen";
import { onboardingScreens } from "@/lib/onboarding/onboardingScreens";
import { previousScreen } from "@/lib/onboarding/previousScreen";
import { seasonBannerShown } from "@/lib/onboarding/seasonBannerShown";

const PAST_FIRST_LOG = {
  step: "finish" as const,
  firstLogAt: "2026-12-13T10:00:00Z",
  seasonBannerDismissed: false,
};

const DONE = {
  step: "done" as const,
  firstLogAt: "2026-12-13T10:00:00Z",
  seasonBannerDismissed: false,
};

describe("seasonBannerShown", () => {
  it("shows once past first_log (or done) with zero live seasons, Long Term unarchived, and not dismissed", () => {
    expect(seasonBannerShown({ onboarding: PAST_FIRST_LOG, seasonsCount: 0, archived: new Set() })).toBe(true);
    expect(seasonBannerShown({ onboarding: DONE, seasonsCount: 0, archived: new Set(["runs"]) })).toBe(true);
    // Done without firstLogAt (e.g. a legacy account with entries) also counts as past first_log.
    expect(seasonBannerShown({ onboarding: { ...DONE, firstLogAt: null }, seasonsCount: 0, archived: new Set() })).toBe(true);
  });

  it("never flashes before onboarding, seasons, or archived tabs resolve", () => {
    expect(seasonBannerShown({ onboarding: null, seasonsCount: 0, archived: new Set() })).toBe(false);
    expect(seasonBannerShown({ onboarding: DONE, seasonsCount: null, archived: new Set() })).toBe(false);
    expect(seasonBannerShown({ onboarding: DONE, seasonsCount: 0, archived: null })).toBe(false);
  });

  it("stays hidden before the first log is recorded", () => {
    for (const step of ["install", "signup", "intent", "season", "tabs", "notifications", "first_log"] as const) {
      expect(
        seasonBannerShown({ onboarding: { step, firstLogAt: null, seasonBannerDismissed: false }, seasonsCount: 0, archived: new Set() }),
        step,
      ).toBe(false);
    }
  });

  it("hides as soon as the user has a live season (including the owner)", () => {
    expect(seasonBannerShown({ onboarding: DONE, seasonsCount: 1, archived: new Set() })).toBe(false);
    expect(seasonBannerShown({ onboarding: DONE, seasonsCount: 4, archived: new Set() })).toBe(false);
  });

  it("hides when dismissed", () => {
    expect(seasonBannerShown({ onboarding: { ...DONE, seasonBannerDismissed: true }, seasonsCount: 0, archived: new Set() })).toBe(false);
  });

  it("hides when Long Term is archived", () => {
    expect(seasonBannerShown({ onboarding: DONE, seasonsCount: 0, archived: new Set(["longterm"]) })).toBe(false);
  });
});

describe("season removed from blocking onboarding", () => {
  it("runs intent → text_size → tabs, and Back from tabs returns to text_size", () => {
    for (const kind of ["phone", "computer"] as const) {
      expect(onboardingScreens(kind, ["shape"])).not.toContain("season");
      expect(nextScreen("intent", kind, ["shape"], null)).toBe("text_size");
      expect(nextScreen("text_size", kind, ["shape"], null)).toBe("tabs");
      expect(previousScreen("tabs", kind, ["shape"])).toBe("text_size");
    }
  });

  it("routes any existing row at step = 'season' straight to tabs", () => {
    expect(flowScreen("season", "phone", false, null)).toBe("tabs");
    expect(flowScreen("season", "computer", false, null)).toBe("tabs");
    expect(flowScreen("season", "phone", true, null)).toBe("targets");
  });
});

describe("SeasonBanner and SeasonStep UI", () => {
  it("links the original plan, optional dates and past seasons without rewriting the plan", () => {
    const season = { name: "Winter", plan: "Read slowly.\nKeep a margin.", starts_on: "2026-12-16", ends_on: null };
    const html = renderToStaticMarkup(createElement(CurrentSeason, { season, hasPast: true }));
    expect(html).toContain('href="/tabs/long-term"');
    expect(html).toContain(season.name);
    expect(html).toContain(season.plan);
    expect(html).toContain("From Dec 16, 2026");
    expect(html).toContain("dated updates and past seasons");
  });

  it("renders a prominent Life happens in seasons. banner linking to the season form with a Later dismiss button", () => {
    const html = renderToStaticMarkup(createElement(SeasonBanner, { onDismissed: () => {} }));
    expect(html).toContain("Life happens in seasons.");
    expect(html).toContain('href="/tabs/long-term/new"');
    expect(html).toContain("Start a season");
    expect(html).toContain("Dismiss season banner");
    expect(html).toContain("Later");
  });

  it("renders SeasonStep with custom submit label and Cancel button when opened from the banner", () => {
    const html = renderToStaticMarkup(
      createElement(SeasonStep, { intents: ["job"], submitLabel: "Create season", onCancel: () => {}, onDone: () => {} }),
    );
    expect(html).toContain("Start a season");
    expect(html).toContain(">Goals</button>");
    expect(html).toContain(">Free text</button>");
    expect(html).toContain(">Create season</button>");
    expect(html).toContain(">Cancel</button>");
  });

  it("renders a single free-text Plan box when Free text mode is selected", () => {
    const html = renderToStaticMarkup(
      createElement(SeasonStep, { intents: ["job"], initialMode: "free", onDone: () => {} }),
    );
    expect(html).toContain(">Plan</span>");
    expect(html).not.toContain(">Goals</span>");
    expect(html).not.toContain("+ Add goal");
  });

  it("places SeasonBanner above Reminders and above the tab cards on /tabs", () => {
    const src = readFileSync(new URL("../../app/tabs/page.tsx", import.meta.url), "utf8");
    const rem = src.indexOf("<Reminders />");
    const banner = src.indexOf("<SeasonBanner");
    const apply = src.indexOf("<ApplyReminders");
    const grid = src.indexOf('<div className="grid-2">');
    expect(rem).toBeGreaterThan(-1);
    expect(banner).toBeGreaterThan(-1);
    expect(rem).toBeGreaterThan(banner);
    expect(src.indexOf("<CurrentSeason")).toBeGreaterThan(-1);
    expect(src.indexOf("<CurrentSeason")).toBeLessThan(rem);
    expect(src).toContain('href="/chat"');
    expect(src).not.toContain('title="Seasons"');
    expect(apply).toBeGreaterThan(banner);
    expect(grid).toBeGreaterThan(apply);
  });
});
