// Signed-out screens: sign in and sign up each offer the other, and every screen reached from
// the welcome screen has a way back.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));

import { InstallScreen } from "@/components/onboarding/InstallScreen";
import { SignupScreen } from "@/components/onboarding/SignupScreen";

const noop = () => {};
const signup = (props: { signIn?: boolean; onBack?: () => void }) =>
  renderToStaticMarkup(
    createElement(SignupScreen, { googleFirst: false, next: "/", initialError: null, onSwitch: noop, ...props }),
  );

describe("signed-out navigation", () => {
  it("Sign in offers Sign up, and Sign up offers Sign in", () => {
    const signIn = signup({ signIn: true });
    expect(signIn).toContain("<h1>Sign in</h1>");
    expect(signIn).toMatch(/New to Talos\? <button[^>]*>Sign up<\/button>/);

    const signUp = signup({});
    expect(signUp).toContain("Sign up for Talos");
    expect(signUp).toMatch(/Already have an account\? <button[^>]*>Sign in<\/button>/);
  });

  it("shows Back only when there is somewhere to go back to", () => {
    expect(signup({ onBack: noop })).toContain('class="ob-back"');
    expect(signup({})).not.toContain('class="ob-back"');
    expect(renderToStaticMarkup(createElement(InstallScreen, { device: "android", browser: "android-chrome", safari: null, onContinue: noop, onBack: noop }))).toContain('class="ob-back"');
    expect(renderToStaticMarkup(createElement(InstallScreen, { device: "android", browser: "android-chrome", safari: null, onContinue: noop }))).not.toContain('class="ob-back"');
  });

  it("neither Sign in nor Sign up asks for a password", () => {
    for (const html of [signup({ signIn: true }), signup({})]) {
      expect(html).not.toContain('type="password"');
      expect(html).not.toMatch(/password/i);
      expect(html).toContain("Email me a code");
    }
  });
});
