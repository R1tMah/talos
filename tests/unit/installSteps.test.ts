// Each browser's install steps name the control that's on its screen, December 2026.
import { describe, expect, it } from "vitest";
import type { Browser } from "@/lib/onboarding/detectBrowser";
import { installSteps } from "@/lib/onboarding/installSteps";

const text = (b: Browser, safari: number | null = null) => installSteps(b, safari).map((s) => s.text.replaceAll("**", "")).join(" | ");
const icons = (b: Browser, safari: number | null = null) => installSteps(b, safari).map((s) => s.icon);

describe("installSteps", () => {
  it("follows Safari's menu by version on iPhone: ☰ in 27, ••• in 26, Share before", () => {
    expect(icons("iphone-safari", 27)).toEqual(["lines", "more", "add", "app"]);
    expect(text("iphone-safari", 27)).toMatch(/^Tap ☰ to the left of the address, then Share\. \| Tap View More\./);
    expect(icons("iphone-safari", 26)).toEqual(["dots", "more", "add", "app"]);
    expect(text("iphone-safari", 26)).toContain("Tap ••• next to the address");
    expect(icons("iphone-safari", 18)).toEqual(["share", "add", "app"]);
    expect(text("iphone-safari", 18)).not.toContain("View More");
  });

  it("treats an unknown Safari version as the newest", () => {
    expect(installSteps("iphone-safari", null)).toEqual(installSteps("iphone-safari", 28));
  });

  it("keeps Open as Web App on, so the Home Screen icon opens as an app", () => {
    expect(text("iphone-safari", 27)).toContain("leave Open as Web App on");
  });

  it("sends iOS browsers and in-app browsers to Safari, with a Copy link step", () => {
    for (const b of ["ios-browser", "ios-in-app"] as const) {
      expect(text(b), b).toContain("Safari");
      expect(installSteps(b, null).some((s) => s.copy), b).toBe(true);
    }
    expect(text("ios-in-app")).toContain("Open in Safari");
    expect(text("android-in-app")).toContain("Open in Chrome");
  });

  it("names each Android browser's own menu", () => {
    expect(text("android-chrome")).toContain("Tap ⋮ at the top right. | Tap Install app");
    expect(text("android-samsung")).toContain("Add page to, then Home screen");
    expect(text("android-firefox")).toContain("Add to Home screen");
  });

  it("installs on desktop Chrome, Edge and Safari, and gives nothing to browsers that can't", () => {
    expect(text("desktop-chrome")).toContain("Install page as app");
    expect(text("desktop-edge")).toContain("App available");
    expect(text("desktop-safari")).toContain("Add to Dock");
    expect(installSteps("desktop-other", null)).toEqual([]);
  });
});
