// The QR "get Talos on your phone" screen is the computer's last step, so a phone that reads as a
// computer is told to scan a code with itself. Real user agents, in every mode Safari and Chrome
// send them, must land on the right side, and no stored step may take a phone to that screen.
import { describe, expect, it } from "vitest";
import { deviceKind } from "@/lib/onboarding/deviceKind";
import { flowScreen } from "@/lib/onboarding/flowScreen";
import { onboardingScreens } from "@/lib/onboarding/onboardingScreens";
import type { OnboardingStep } from "@/lib/onboarding/types";

const MAC_SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15";
const IOS = (app: string) => `Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${app}`;

const PHONES: [string, string, string, number][] = [
  ["iPhone Safari", IOS("Version/18.2 Mobile/15E148 Safari/604.1"), "iPhone", 5],
  ["iPhone Home Screen app", IOS("Mobile/15E148"), "iPhone", 5],
  ["iPhone Chrome", IOS("CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1"), "iPhone", 5],
  ["iPhone Google app", IOS("GSA/345.0.689 Mobile/15E148 Safari/604.1"), "iPhone", 5],
  ["iPhone Instagram", IOS("Mobile/15E148 Instagram 360.0.0.0"), "iPhone", 5],
  ["iPhone Safari, Request Desktop Website, platform iPhone", MAC_SAFARI, "iPhone", 5],
  ["iPhone Safari, Request Desktop Website, platform MacIntel", MAC_SAFARI, "MacIntel", 5],
  ["iPad Safari (desktop site by default)", MAC_SAFARI, "MacIntel", 5],
  ["iPad mini, mobile site", "Mozilla/5.0 (iPad; CPU OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1", "iPad", 5],
  ["Android Chrome", "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", "Linux armv81", 5],
  ["Samsung Internet", "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36", "Linux armv81", 5],
];

const COMPUTERS: [string, string, string, number][] = [
  ["Mac Safari", MAC_SAFARI, "MacIntel", 0],
  ["Mac Chrome", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "MacIntel", 0],
  ["Windows Chrome", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Win32", 0],
  ["Windows touch laptop", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0", "Win32", 10],
];

const STEPS: OnboardingStep[] = ["install", "signup", "intent", "season", "tabs", "notifications", "first_log", "finish", "done"];

describe("phone or computer, across real user agents", () => {
  it.each(PHONES)("%s is a phone", (_, userAgent, platform, maxTouchPoints) => {
    expect(deviceKind({ userAgent, platform, maxTouchPoints })).toBe("phone");
  });

  it.each(COMPUTERS)("%s is a computer", (_, userAgent, platform, maxTouchPoints) => {
    expect(deviceKind({ userAgent, platform, maxTouchPoints })).toBe("computer");
  });
});

describe("reading a real navigator", () => {
  // A browser's navigator keeps userAgent, platform and maxTouchPoints as getters on its
  // prototype, not as own properties, so code that spreads it reads nothing.
  class FakeNavigator {
    constructor(private ua: string, private plat: string, private touch: number) {}
    get userAgent() { return this.ua; }
    get platform() { return this.plat; }
    get maxTouchPoints() { return this.touch; }
  }

  it.each(PHONES)("%s is a phone", (_, userAgent, platform, maxTouchPoints) => {
    expect(deviceKind(new FakeNavigator(userAgent, platform, maxTouchPoints))).toBe("phone");
  });

  it.each(COMPUTERS)("%s is a computer", (_, userAgent, platform, maxTouchPoints) => {
    expect(deviceKind(new FakeNavigator(userAgent, platform, maxTouchPoints))).toBe("computer");
  });
});

describe("a phone never reaches the QR screen", () => {
  it("from any stored step, logged or not, on targets or not", () => {
    for (const step of STEPS)
      for (const targets of [false, true])
        for (const loggedAt of [null, "2026-12-12T12:00:00Z"])
          expect(flowScreen(step, "phone", targets, loggedAt), `${step} ${targets} ${loggedAt}`).not.toBe("phone");
  });

  it("or through the screen order", () => {
    for (const intents of [[], ["shape"], ["job"]] as const) expect(onboardingScreens("phone", [...intents])).not.toContain("phone");
  });
});
