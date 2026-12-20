// The notifications step: a "Notifications on" switch, the nudge hour when on, and a way
// forward (never an hour picker) where push can't work.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));

import { InstallScreen } from "@/components/onboarding/InstallScreen";
import { NotificationsStep } from "@/components/onboarding/NotificationsStep";
import { SignupScreen } from "@/components/onboarding/SignupScreen";
import type { Browser } from "@/lib/onboarding/detectBrowser";
import { checklistText } from "@/lib/onboarding/checklistText";
import { notificationsView } from "@/lib/onboarding/notificationsView";
import { showInstallScreen } from "@/lib/onboarding/showInstallScreen";
import { unblockSteps } from "@/lib/onboarding/unblockSteps";
import { deviceState, type DeviceState } from "@/lib/push/deviceState";

const show = (d: DeviceState | null, initialOn?: boolean) =>
  renderToStaticMarkup(createElement(NotificationsStep, { onDone: () => {}, initialDevice: d, initialOn }));
const HOUR_PICKER = "<select";

describe("notificationsView", () => {
  it("maps each device state to what the step shows", () => {
    expect(notificationsView(null)).toBe("loading");
    expect(notificationsView("off")).toBe("choose");
    expect(notificationsView("on")).toBe("choose");
    expect(notificationsView("blocked")).toBe("blocked");
    expect(notificationsView("install")).toBe("install");
    expect(notificationsView("unsupported")).toBe("unsupported");
  });
});

describe("NotificationsStep", () => {
  it("shows a Notifications on switch starting off, with no hour picker until turned on", () => {
    const html = show("off");
    expect(html).toContain("Notifications on");
    expect(html).toMatch(/role="switch"[^>]*aria-checked="false"/);
    expect(html).not.toContain(HOUR_PICKER);
    expect(html).toMatch(/<button type="button" class="btn btn-primary btn-block">Continue<\/button>/);
  });

  it("lets them choose the time when the switch is on", () => {
    const html = show("off", true);
    expect(html).toMatch(/role="switch"[^>]*aria-checked="true"/);
    expect(html).toContain(HOUR_PICKER);
    expect(html).toContain("Nudge at");
    expect(html).toContain("9 PM");
    expect(html).toMatch(/<button type="button" class="btn btn-primary btn-block">Continue<\/button>/);
  });

  it("defaults the switch on and shows the time picker when notifications are already on", () => {
    const html = show("on");
    expect(html).toMatch(/role="switch"[^>]*aria-checked="true"/);
    expect(html).toContain(HOUR_PICKER);
    expect(html).toContain("Nudge at");
    expect(html).toMatch(/<button type="button" class="btn btn-primary btn-block">Continue<\/button>/);
  });

  it("never shows the hour picker or switch where notifications can't work, and always has a way on", () => {
    for (const d of ["blocked", "install", "unsupported"] as const) {
      const html = show(d);
      expect(html, d).not.toContain(HOUR_PICKER);
      expect(html, d).not.toContain('role="switch"');
      expect(html, d).toMatch(/Not now|Finish setup now|Continue/);
    }
  });

  it("tells an iPhone in Safari to use the Home Screen app, and lets setup finish now", () => {
    const html = show("install");
    expect(html).toContain("Add to Home Screen");
    expect(html).toContain("Finish setup now");
  });

  it("gives iPhone Safari the Home Screen steps, and the installed app shows the switch", () => {
    const iphone = { ios: true, supported: true, permission: "default" as const, subscribed: false };
    const steps = ["In Safari, tap the 3 lines.", "Tap Share, then Add to Home Screen.", "Open Talos from your Home Screen."];
    const safari = show(deviceState({ ...iphone, standalone: false }));
    expect(safari).toContain("Notifications need the Home Screen app");
    for (const s of steps) expect(safari).toContain(`<li>${s}</li>`);
    const installed = show(deviceState({ ...iphone, standalone: true }));
    expect(installed).toContain('role="switch"');
    expect(installed).not.toContain("Home Screen");
  });

  it("offers Check again when blocked", () => {
    expect(show("blocked")).toContain("Check again");
  });

  it("disables the switch and Continue until the device has been read", () => {
    const html = show(null);
    expect(html).toMatch(/role="switch"[^>]*disabled/);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Continue/);
  });
});

describe("InstallScreen and checklist Home Screen steps", () => {
  const screen = (device: "ios-safari" | "ios-other" | "android" | "desktop", browser: Browser, safari: number | null = null) =>
    renderToStaticMarkup(createElement(InstallScreen, { device, browser, safari, onContinue: () => {} }));
  const words = (html: string) => html.replace(/<[^>]+>/g, "");

  it("gives iPhone Safari 27 the ☰, Share, View More, Add to Home Screen steps", () => {
    const html = words(screen("ios-safari", "iphone-safari", 27));
    expect(html).toContain("Tap ☰ to the left of the address, then Share.");
    expect(html).toContain("Tap View More.");
    expect(html).toContain("Tap Add to Home Screen, leave Open as Web App on, then tap Add.");
    expect(html).toContain("Open Talos from your Home Screen and sign up there.");
  });

  it("says why to install, and on iPhone that notifications need it", () => {
    const ios = words(screen("ios-safari", "iphone-safari", 27));
    expect(ios).toContain("you only sign in once");
    expect(ios).toContain("notifications only work from the Home Screen");
    expect(words(screen("android", "android-chrome"))).not.toContain("only work from the Home Screen");
  });

  it("uses the same steps in the Home Screen checklist hint", () => {
    expect(checklistText.home_screen.hint).toContain("in Safari, tap ☰ (or •••), then Share, View More, Add to Home Screen");
  });

  it("offers Continue in the browser as a second button, with the trade-off, on phone browsers", () => {
    for (const [device, browser] of [["ios-safari", "iphone-safari"], ["ios-other", "ios-in-app"], ["android", "android-chrome"]] as const) {
      const html = screen(device, browser);
      expect(html, device).toMatch(/<button type="button" class="btn">Continue in the browser<\/button>/);
      expect(words(html), device).toMatch(/You can (add|install) it later from the setup checklist\./);
    }
    expect(words(screen("ios-safari", "iphone-safari"))).toContain("Until then, there are no notifications.");
    const desktop = screen("desktop", "desktop-chrome");
    expect(desktop).toMatch(/class="btn btn-primary">Continue in the browser/);
    expect(words(desktop)).not.toContain("setup checklist");
  });

  it("tells a browser that can't install so, instead of showing steps", () => {
    expect(words(screen("desktop", "desktop-other"))).toMatch(/This browser can(&#x27;|')t install Talos\./);
  });

  it("shows Add to your home screen on SignupScreen when onInstall is provided (phone browsers) and hides it otherwise", () => {
    const withBack = renderToStaticMarkup(
      createElement(SignupScreen, { googleFirst: false, next: "/", initialError: null, onSwitch: () => {}, onInstall: () => {} }),
    );
    expect(withBack).toContain("Sign up for Talos");
    expect(withBack).toContain("Add to your home screen");
    const withoutBack = renderToStaticMarkup(
      createElement(SignupScreen, { googleFirst: false, next: "/", initialError: null, onSwitch: () => {} }),
    );
    expect(withoutBack).not.toContain("Add to your home screen");
  });


});

describe("showInstallScreen", () => {
  const base = { invite: false, hasOAuthReturn: false, next: "/" };

  it("shows install instructions first on any phone browser, even without ?invite", () => {
    for (const device of ["ios-safari", "ios-other", "android"] as const) {
      expect(showInstallScreen({ ...base, device }), device).toBe(true);
    }
  });

  it("skips install when already running installed, or on desktop without ?invite", () => {
    expect(showInstallScreen({ ...base, device: "installed", invite: true })).toBe(false);
    expect(showInstallScreen({ ...base, device: "desktop" })).toBe(false);
    expect(showInstallScreen({ ...base, device: "desktop", invite: true })).toBe(true);
  });

  it("skips install for OAuth returns and connector OAuth consent", () => {
    expect(showInstallScreen({ ...base, device: "ios-safari", hasOAuthReturn: true })).toBe(false);
    expect(showInstallScreen({ ...base, device: "ios-safari", next: "/api/oauth/authorize?client_id=x" })).toBe(false);
  });
});

describe("unblockSteps", () => {
  const ua = {
    iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
    android: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    macSafari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
    macChrome: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    firefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
  };
  const steps = (userAgent: string, platform = "MacIntel", maxTouchPoints = 0) => unblockSteps({ userAgent, platform, maxTouchPoints }).join(" ");

  it("sends an iPhone or iPad to the Settings app", () => {
    expect(steps(ua.iphone, "iPhone", 5)).toContain("Settings app");
    expect(steps(ua.macSafari, "MacIntel", 5)).toContain("Settings app"); // iPadOS
  });
  it("gives Android Chrome its site settings", () => {
    expect(steps(ua.android, "Linux armv8l", 5)).toContain("Site settings");
  });
  it("tells Safari on a Mac from Chrome on a Mac", () => {
    expect(steps(ua.macSafari)).toContain("Safari → Settings → Websites");
    expect(steps(ua.macChrome)).toContain("site settings icon");
  });
  it("gives Firefox its permissions icon", () => {
    expect(steps(ua.firefox, "Win32")).toContain("Send Notifications");
  });
});
