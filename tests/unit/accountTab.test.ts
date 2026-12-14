// Account tab: bottom bar entry, signed-in account summary, and Sign out moved out of Settings.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { accountFromClaims } from "@/lib/account/accountFromClaims";

const state = vi.hoisted(() => ({
  pathname: "/account",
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

import AccountPage from "@/app/account/page";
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

describe("Account tab in TabBar", () => {
  beforeEach(() => {
    state.pathname = "/account";
  });

  it("includes Account in NAV_ITEMS and marks it active on /account", () => {
    expect(NAV_ITEMS.some((i) => i.href === "/account" && i.label === "Account")).toBe(true);
    const html = renderToStaticMarkup(createElement(TabBar));
    expect(html).toContain('href="/account"');
    expect(html).toContain(">Account<");
    expect(html).toContain('aria-current="page"');
  });
});

describe("Account page and SignedInCard", () => {
  it("renders signed-in account details and role labels", () => {
    const ownerHtml = renderToStaticMarkup(
      createElement(SignedInCard, {
        account: { userId: "u1", email: "owner@example.com", name: "Owner", provider: "Google" },
        owner: true,
        onRetry: () => {},
      }),
    );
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

  it("renders ACCOUNT header, Signed in section, and Sign out on /account", () => {
    const html = renderToStaticMarkup(createElement(AccountPage));
    expect(html).toContain("ACCOUNT");
    expect(html).toContain("Signed in");
    expect(html).toContain("Sign out");
  });
});
