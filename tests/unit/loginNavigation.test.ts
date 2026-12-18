// Signed-out screens: sign in and sign up each offer the other, and every screen reached from
// the welcome screen has a way back.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/utils/supabase/client", () => ({ createClient: () => ({}) }));

import { InstallScreen } from "@/components/onboarding/InstallScreen";
import { SignupScreen } from "@/components/onboarding/SignupScreen";
import { PasswordLogin } from "@/components/PasswordLogin";

const noop = () => {};
const signup = (props: { signIn?: boolean; onBack?: () => void }) =>
  renderToStaticMarkup(
    createElement(SignupScreen, { googleFirst: false, next: "/", initialError: null, onPassword: noop, onSwitch: noop, ...props }),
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
    expect(renderToStaticMarkup(createElement(InstallScreen, { device: "android", onContinue: noop, onBack: noop }))).toContain('class="ob-back"');
    expect(renderToStaticMarkup(createElement(InstallScreen, { device: "android", onContinue: noop }))).not.toContain('class="ob-back"');
    expect(renderToStaticMarkup(createElement(PasswordLogin, { onBack: noop }))).toContain('class="ob-back"');
    expect(renderToStaticMarkup(createElement(PasswordLogin, {}))).not.toContain('class="ob-back"');
  });
});
