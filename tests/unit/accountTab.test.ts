// Settings > Your account: removed from the bottom TabBar, linked at the top of Settings,
// and rendered on /settings/account with the signed-in account summary and Sign out.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { accountFromClaims } from "@/lib/account/accountFromClaims";

const state = vi.hoisted(() => ({
  pathname: "/settings",
}));

vi.mock("next/navigation", () => ({
  usePathname: () => state.pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/ai/useAiOff", () => ({ useAiOff: () => false }));
vi.mock("@/lib/features/useFeatures", () => ({ useFeatures: () => new Set<string>() }));
vi.mock("@/lib/workoutClock", () => ({ useWorkoutClock: () => ({ startedAt: null }) }));
vi.mock("@/lib/onboarding/useDesktopSetup", () => ({ useDesktopSetup: () => ({ items: [], active: false, dismiss: async () => {} }) }));
vi.mock("@/lib/useIsOwner", () => ({ useIsOwner: () => null }));
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: { getClaims: () => new Promise(() => {}) },
    rpc: () => new Promise(() => {}),
  }),
}));

import SettingsAccountPage from "@/app/settings/account/page";
import { SignedInCard } from "@/components/SignedInCard";
import { NAV_ITEMS, TabBar } from "@/components/TabBar";

describe("accountFromClaims", () => {
  it("parses email, name and formatted provider from JWT claims", () => {
    expect(
      accountFromClaims({
        sub: "u1",
        email: "  alex@example.com ",
        user_metadata: { full_name: "Alex Doe" },
        app_metadata: { provider: "google" },
      }),
    ).toEqual({
      userId: "u1",
      email: "alex@example.com",
      name: "Alex Doe",
      provider: "Google",
    });

    expect(
      accountFromClaims({
        sub: "u2",
        email: "beta@example.com",
        user_metadata: { name: "Beta User" },
        app_metadata: { providers: ["email"] },
      }),
    ).toEqual({
      userId: "u2",
      email: "beta@example.com",
      name: "Beta User",
      provider: "Email",
    });
  });

  it("returns null without a user id", () => {
    expect(accountFromClaims(null)).toBeNull();
    expect(accountFromClaims({})).toBeNull();
  });
});

describe("TabBar", () => {
  beforeEach(() => {
    state.pathname = "/settings";
  });

  it("does not put Account in the bottom TabBar", () => {
    expect(NAV_ITEMS.some((i) => i.href === "/account")).toBe(false);
    const html = renderToStaticMarkup(createElement(TabBar));
    expect(html).not.toContain('href="/account"');
  });
});

describe("Settings > Your account and SignedInCard", () => {
  it("links Your account at the top of Settings to /settings/account", () => {
    const src = readFileSync(new URL("../../app/settings/page.tsx", import.meta.url), "utf8");
    const acct = src.indexOf('href="/settings/account"');
    const targets = src.indexOf('href="/settings/targets"');
    expect(acct).toBeGreaterThan(-1);
    expect(targets).toBeGreaterThan(acct);
    expect(src).toContain("Your account");
    expect(src).not.toContain("<AccountSection");
  });

  it("renders signed-in account details and role labels", () => {
    const ownerHtml = renderToStaticMarkup(
      createElement(SignedInCard, {
        account: { userId: "u1", email: "owner@example.com", name: "Owner", provider: "Google" },
        owner: true,
        onRetry: () => {},
      }),
    );
    expect(ownerHtml).toContain('class="card pad"');
    expect(ownerHtml).toContain("owner@example.com");
    expect(ownerHtml).toContain("Google · Owner");

    const betaHtml = renderToStaticMarkup(
      createElement(SignedInCard, {
        account: { userId: "u2", email: "friend@example.com", name: null, provider: "Email" },
        owner: false,
        onRetry: () => {},
      }),
    );
    expect(betaHtml).toContain("friend@example.com");
    expect(betaHtml).toContain("Email · Beta");
  });

  it("renders Retry when account claims fail to load", () => {
    const html = renderToStaticMarkup(createElement(SignedInCard, { account: "failed", owner: null, onRetry: () => {} }));
    expect(html).toContain("Retry");
  });

  it("renders Account header with back to Settings, Signed in section, and Sign out on /settings/account", () => {
    const html = renderToStaticMarkup(createElement(SettingsAccountPage));
    expect(html).toContain("Account");
    expect(html).toContain('href="/settings"');
    expect(html).toContain("Signed in");
    expect(html).toContain("Sign out");
  });
});
