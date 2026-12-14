// The notifications step: "Notifications on?" radio buttons, the nudge hour when Yes is
// chosen, and a way forward (never an hour picker) where push can't work.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));

import { InstallScreen } from "@/components/onboarding/InstallScreen";
import { NotificationsStep } from "@/components/onboarding/NotificationsStep";
import { checklistText } from "@/lib/onboarding/checklistText";
import { notificationsView } from "@/lib/onboarding/notificationsView";
import { unblockSteps } from "@/lib/onboarding/unblockSteps";
import { deviceState, type DeviceState } from "@/lib/push/deviceState";

const show = (d: DeviceState | null, initialChoice?: "yes" | "no" | null) =>
  renderToStaticMarkup(createElement(NotificationsStep, { onDone: () => {}, initialDevice: d, initialChoice }));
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
  it("shows a Notifications on? radio button with no hour picker until Yes is chosen", () => {
    const html = show("off");
    expect(html).toContain("Notifications on?");
    expect(html).toMatch(/type="radio"[^>]*value="yes"/);
    expect(html).toMatch(/type="radio"[^>]*value="no"/);
    expect(html).not.toContain("checked");
    expect(html).not.toContain(HOUR_PICKER);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Continue/);
  });

  it("lets them choose the time once Yes is selected", () => {
    const html = show("off", "yes");
    expect(html).toMatch(/<input[^>]*checked=""[^>]*value="yes"/);
    expect(html).toContain(HOUR_PICKER);
    expect(html).toContain("Nudge at");
    expect(html).toContain("9 PM");
    expect(html).toMatch(/<button type="button" class="btn btn-primary btn-block">Continue<\/button>/);
  });

  it("hides the time picker and enables Continue when No is selected", () => {
    const html = show("off", "no");
    expect(html).toMatch(/<input[^>]*checked=""[^>]*value="no"/);
    expect(html).not.toContain(HOUR_PICKER);
    expect(html).toMatch(/<button type="button" class="btn btn-primary btn-block">Continue<\/button>/);
  });

  it("defaults Yes and shows the time picker when notifications are already on", () => {
    const html = show("on");
    expect(html).toMatch(/<input[^>]*checked=""[^>]*value="yes"/);
    expect(html).toContain(HOUR_PICKER);
    expect(html).toContain("Nudge at");
    expect(html).toMatch(/<button type="button" class="btn btn-primary btn-block">Continue<\/button>/);
  });

  it("never shows the hour picker or radio where notifications can't work, and always has a way on", () => {
    for (const d of ["blocked", "install", "unsupported"] as const) {
      const html = show(d);
      expect(html, d).not.toContain(HOUR_PICKER);
      expect(html, d).not.toContain("Notifications on?");
      expect(html, d).toMatch(/Not now|Finish setup now|Continue/);
    }
  });

  it("tells an iPhone in Safari to use the Home Screen app, and lets setup finish now", () => {
    const html = show("install");
    expect(html).toContain("Add to Home Screen");
    expect(html).toContain("Finish setup now");
  });

  it("gives iPhone Safari the Home Screen steps, and the installed app shows the radio", () => {
    const iphone = { ios: true, supported: true, permission: "default" as const, subscribed: false };
    const steps = ["In Safari, tap the 3 lines.", "Tap Share, then Add to Home Screen.", "Open Talos from your Home Screen."];
    const safari = show(deviceState({ ...iphone, standalone: false }));
    expect(safari).toContain("Notifications need the Home Screen app");
    for (const s of steps) expect(safari).toContain(`<li>${s}</li>`);
    const installed = show(deviceState({ ...iphone, standalone: true }));
    expect(installed).toContain("Notifications on?");
    expect(installed).not.toContain("Home Screen");
  });

  it("offers Check again when blocked", () => {
    expect(show("blocked")).toContain("Check again");
  });

  it("disables Continue until the device has been read", () => {
    expect(show(null)).toMatch(/<button[^>]*disabled[^>]*>Continue/);
  });
});

describe("InstallScreen and checklist Home Screen steps", () => {
  it("gives ios-safari the 3 lines, Share, Add to Home Screen steps", () => {
    const html = renderToStaticMarkup(createElement(InstallScreen, { device: "ios-safari", onContinue: () => {} })).replace(/<[^>]+>/g, "");
    expect(html).toContain("In Safari, tap the 3 lines.");
    expect(html).toContain("Tap Share, then Add to Home Screen, then Add.");
    expect(html).toContain("Open Talos from your Home Screen and sign up there.");
  });

  it("uses the same 3-lines steps in the Home Screen checklist hint", () => {
    expect(checklistText.home_screen.hint).toContain("in Safari, tap the 3 lines, then Share, then Add to Home Screen");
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
