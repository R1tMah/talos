// The welcome screen explains TALOS before anything asks: every path to the install guide
// passes through it, and only a sign-in already under way skips both.
import { describe, expect, it } from "vitest";
import { showInstallScreen } from "@/lib/onboarding/showInstallScreen";
import { skipsWelcome } from "@/lib/onboarding/skipsWelcome";

describe("skipsWelcome", () => {
  it("shows the welcome screen before every install guide: ?invite, ?next=, phone or desktop", () => {
    for (const device of ["ios-safari", "ios-other", "android", "desktop"] as const)
      for (const invite of [false, true])
        for (const next of ["/", "/nutrition", "/settings/notifications"]) {
          const install = showInstallScreen({ device, invite, hasOAuthReturn: false, next });
          expect(skipsWelcome({ hasOAuthReturn: false, next }), `${device} ${invite} ${next}`).toBe(false);
          expect(install, `${device} ${invite} ${next}`).toBe(device !== "desktop" || invite);
        }
  });

  it("skips it, and the install guide, for Google's return and connector consent", () => {
    expect(skipsWelcome({ hasOAuthReturn: true, next: "/" })).toBe(true);
    expect(skipsWelcome({ hasOAuthReturn: false, next: "/api/oauth/authorize?client_id=x" })).toBe(true);
  });
});
