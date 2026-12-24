// Beta onboarding's pure logic: device detection, the step machine and resume,
// first-entry detection, and the once-only day-2/3 banner.

import { describe, expect, it } from "vitest";
import { authErrorText } from "@/lib/onboarding/authErrorText";
import { detectDevice, type DeviceInfo } from "@/lib/onboarding/detectDevice";
import { firstEntryFound } from "@/lib/onboarding/firstEntryFound";
import { goalsPlan } from "@/lib/onboarding/goalsPlan";
import { logExamples } from "@/lib/onboarding/logExamples";
import { onboardingRedirect } from "@/lib/onboarding/onboardingRedirect";
import type { OnboardingState } from "@/lib/onboarding/types";
import { resumeStep } from "@/lib/onboarding/resumeStep";
import { safeNext } from "@/lib/safeNext";
import { secondPathOffer } from "@/lib/onboarding/secondPathOffer";

const UA = {
  iphoneSafari: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  iphoneChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  iphoneInstagram: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 360.0.0.30.109",
  iphoneGmailApp: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148",
  ipadDesktopMode: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
  android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  macChrome: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};
const dev = (userAgent: string, more: Partial<DeviceInfo> = {}): DeviceInfo => ({
  userAgent,
  platform: /Macintosh/.test(userAgent) ? "MacIntel" : /iPhone/.test(userAgent) ? "iPhone" : "Linux armv8l",
  maxTouchPoints: /iPhone|Android/.test(userAgent) ? 5 : 0,
  standalone: false,
  ...more,
});

describe("detectDevice", () => {
  it("tells iPhone Safari from other iPhone browsers and in-app browsers", () => {
    expect(detectDevice(dev(UA.iphoneSafari))).toBe("ios-safari");
    expect(detectDevice(dev(UA.iphoneChrome))).toBe("ios-other");
    expect(detectDevice(dev(UA.iphoneInstagram))).toBe("ios-other");
    expect(detectDevice(dev(UA.iphoneGmailApp))).toBe("ios-other");
  });
  it("treats an iPad asking for the desktop site as iOS, but a Mac as desktop", () => {
    expect(detectDevice(dev(UA.ipadDesktopMode, { maxTouchPoints: 5 }))).toBe("ios-safari");
    expect(detectDevice(dev(UA.ipadDesktopMode))).toBe("desktop");
  });
  it("finds Android and desktop", () => {
    expect(detectDevice(dev(UA.android))).toBe("android");
    expect(detectDevice(dev(UA.macChrome))).toBe("desktop");
  });
  it("skips install when already running installed, on any device", () => {
    for (const ua of Object.values(UA)) expect(detectDevice(dev(ua, { standalone: true }))).toBe("installed");
  });
});

describe("resumeStep", () => {
  it("resumes at the saved step", () => {
    expect(resumeStep("intent", false)).toBe("intent");
    expect(resumeStep("season", false)).toBe("season");
    expect(resumeStep("tabs", true)).toBe("tabs");
    expect(resumeStep("first_log", true)).toBe("done");
    expect(resumeStep("notifications", true)).toBe("notifications");
    expect(resumeStep("done", false)).toBe("done");
  });
  it("never puts someone with entries and nothing saved (the owner) into onboarding", () => {
    expect(resumeStep(null, true)).toBe("done");
  });
  it("treats a failed read as done rather than onboarding an established user", () => {
    expect(resumeStep(null, null)).toBe("done");
  });
  it("starts a new, signed-in user at What brings you here?", () => {
    expect(resumeStep(null, false)).toBe("intent");
    expect(resumeStep("signup", false)).toBe("intent");
  });
});

describe("onboardingRedirect", () => {
  const at = (step: OnboardingState["step"], path: OnboardingState["path"] = null) => ({ step, path });
  it("sends a reopened app (the start screen) to the current step", () => {
    expect(onboardingRedirect(at("season"), "/")).toBe("/onboarding");
    expect(onboardingRedirect(at("season"), "/tabs")).toBe("/onboarding");
    expect(onboardingRedirect(at("season"), "/tabs/weight")).toBeNull();
    expect(onboardingRedirect(at("notifications"), "/")).toBe("/onboarding");
    expect(onboardingRedirect(at("finish"), "/")).toBe("/onboarding");
  });
  it("routes an in-flight first_log row out of /onboarding and leaves Chat alone", () => {
    expect(onboardingRedirect(at("first_log", "chat"), "/")).toBeNull();
    expect(onboardingRedirect(at("first_log", "connector"), "/")).toBeNull();
    expect(onboardingRedirect(at("first_log"), "/onboarding")).toBe("/tabs");
  });
  it("leaves other screens alone mid-onboarding", () => {
    expect(onboardingRedirect(at("season"), "/settings/tabs")).toBeNull();
    expect(onboardingRedirect(at("season"), "/onboarding")).toBeNull();
  });
  it("does nothing signed out", () => {
    expect(onboardingRedirect(at("signup"), "/")).toBeNull();
    expect(onboardingRedirect(at("install"), "/")).toBeNull();
  });
  it("never shows onboarding once done", () => {
    expect(onboardingRedirect(at("done"), "/")).toBeNull();
    expect(onboardingRedirect(at("done"), "/onboarding")).toBe("/tabs");
    expect(onboardingRedirect(at("done"), "/onboarding/connector")).toBeNull();
  });
});

describe("firstEntryFound", () => {
  const ok = (count: number) => ({ count, error: null });
  const failed = { count: null, error: new Error("x") };
  it("finds a row in any table", () => {
    expect(firstEntryFound([ok(0), ok(1), ok(0)])).toBe(true);
  });
  it("counts a row even when other reads failed", () => {
    expect(firstEntryFound([failed, ok(1)])).toBe(true);
  });
  it("is false with no rows, null when every read failed", () => {
    expect(firstEntryFound([ok(0), failed])).toBe(false);
    expect(firstEntryFound([failed, failed])).toBeNull();
  });
});

describe("secondPathOffer", () => {
  // First log on Mon 2026-12-07 at 9 PM local.
  const first = new Date(2026, 11, 7, 21, 0).toISOString();
  const state = { step: "done" as const, path: "connector" as const, firstLogAt: first, banner: "unseen" as const };
  const on = (day: number, h = 12) => new Date(2026, 11, day, h, 0);

  it("offers in-app logging to a connector-first user on day 2 and day 3 only", () => {
    expect(secondPathOffer(state, on(7, 23))).toBeNull();
    expect(secondPathOffer(state, on(8))).toBe("chat");
    expect(secondPathOffer(state, on(9))).toBe("chat");
    expect(secondPathOffer(state, on(10))).toBeNull();
  });
  it("never pushes the connector at someone who logs in the app", () => {
    for (const d of [7, 8, 9, 10]) expect(secondPathOffer({ ...state, path: "chat" }, on(d))).toBeNull();
  });
  it("counts days by the 4 AM rule", () => {
    expect(secondPathOffer(state, on(8, 2))).toBeNull(); // 2 AM on the 8th is still the 7th
  });
  it("offers it once: never after it was shown or dismissed", () => {
    expect(secondPathOffer({ ...state, banner: "shown" }, on(8))).toBeNull();
    expect(secondPathOffer({ ...state, banner: "dismissed" }, on(9))).toBeNull();
  });
  it("waits until onboarding is done and a path is known", () => {
    expect(secondPathOffer({ ...state, step: "notifications" }, on(8))).toBeNull();
    expect(secondPathOffer({ ...state, path: null }, on(8))).toBeNull();
  });
});

describe("season goals and first-log examples", () => {
  it("writes goals as plan lines, dropping empty ones", () => {
    expect(goalsPlan([" Lose 10 lb ", "", "Bench 225"])).toBe("- Lose 10 lb\n- Bench 225");
  });
  it("keeps a multi-line goal's later lines under it, indented, blank ones as two spaces", () => {
    expect(goalsPlan(["Lose 10 lb\n  by cutting snacks \n\nand walking", "Bench 225"])).toBe(
      "- Lose 10 lb\n    by cutting snacks \n  \n  and walking\n- Bench 225",
    );
    expect(goalsPlan(["\n\n", "  \n Read more"])).toBe("- Read more");
  });
  it("picks examples for the chosen tabs first, then fills with Weight and Nutrition", () => {
    expect(logExamples(["applications"])).toEqual(["applied to Stripe, account manager", "168.4 this morning", "2 eggs and toast with butter"]);
    expect(logExamples(["runs", "leetcode", "applications", "weight"])).toHaveLength(3);
  });
});

describe("signup helpers", () => {
  it("explains sign-in errors in plain words", () => {
    expect(authErrorText({ code: "otp_expired", status: 403 })).toMatch(/didn't match/);
    expect(authErrorText({ code: "over_email_send_rate_limit", status: 429 })).toMatch(/Too many/);
    expect(authErrorText({ status: 429 })).toMatch(/Too many/);
    expect(authErrorText({ code: "signup_disabled" })).toBe("Talos is invite-only for now.");
    // The before-user-created hook's refusal, whatever code Auth wraps it in.
    expect(authErrorText({ code: "unexpected_failure", status: 403, message: "Talos is invite-only for now." })).toBe("Talos is invite-only for now.");
    expect(authErrorText({ name: "AuthRetryableFetchError", status: 500 })).toMatch(/having trouble/i);
    expect(authErrorText({ name: "AuthRetryableFetchError", status: 504 })).toMatch(/having trouble/i);
    expect(authErrorText({ name: "AuthRetryableFetchError", status: 0 })).toMatch(/connection/);
    expect(authErrorText({ name: "AuthRetryableFetchError" })).toMatch(/connection/);
    expect(authErrorText(null)).toBe("Something went wrong. Try again.");
  });
  it("only follows same-site next paths", () => {
    expect(safeNext("/onboarding")).toBe("/onboarding");
    expect(safeNext("//evil.com")).toBe("/");
    expect(safeNext("/\\evil.com")).toBe("/");
    expect(safeNext(null, "/watch")).toBe("/watch");
    expect(safeNext("https://evil.com")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
});
