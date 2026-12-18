// Signed-out screens: sign in and sign up each offer the other, and every screen reached from
// the welcome screen has a way back. Sign in takes a password right on the screen.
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
    expect(renderToStaticMarkup(createElement(InstallScreen, { device: "android", onContinue: noop, onBack: noop }))).toContain('class="ob-back"');
    expect(renderToStaticMarkup(createElement(InstallScreen, { device: "android", onContinue: noop }))).not.toContain('class="ob-back"');
  });

  it("Sign in asks for email and password, with a code as the fallback; Sign up asks for no password", () => {
    const signIn = signup({ signIn: true });
    expect(signIn).toContain('type="password"');
    expect(signIn).toMatch(/<button type="submit"[^>]*>Sign in<\/button>/);
    expect(signIn).toContain("Email me a code instead");
    expect(signIn).not.toContain("Sign in with a password");

    const signUp = signup({});
    expect(signUp).not.toContain('type="password"');
    expect(signUp).toContain("Email me a code");
    expect(signUp).not.toContain("Sign in with a password");
  });
});
