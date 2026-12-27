"use client";

import "@/app/onboarding/onboarding.css";
import { useEffect, useRef, useState } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { afterSignIn } from "@/lib/onboarding/afterSignIn";
import { detectBrowser, type Browser } from "@/lib/onboarding/detectBrowser";
import { detectDevice, type Device } from "@/lib/onboarding/detectDevice";
import { inviteCodeFromSearch } from "@/lib/onboarding/inviteCodeFromSearch";
import { isStandalone } from "@/lib/onboarding/isStandalone";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { safariVersion } from "@/lib/onboarding/safariVersion";
import { savedInviteCode } from "@/lib/onboarding/savedInviteCode";
import { showInstallScreen } from "@/lib/onboarding/showInstallScreen";
import { skipsWelcome } from "@/lib/onboarding/skipsWelcome";
import { safeNext } from "@/lib/safeNext";
import { createClient } from "@/utils/supabase/client";
import { InstallScreen } from "./InstallScreen";
import { SignupScreen } from "./SignupScreen";
import { OnboardingTextSize } from "./OnboardingTextSize";
import { WelcomeScreen } from "./WelcomeScreen";

type SignupView = { kind: "signup"; installDevice?: Exclude<Device, "installed" | "desktop">; signIn?: boolean };
type RegistrationView = SignupView | { kind: "install"; device: Exclude<Device, "installed"> };
type View =
  | { kind: "loading" }
  | { kind: "welcome"; registration: RegistrationView; signIn: SignupView }
  | RegistrationView;

/**
 * /login with onboarding on. The proxy lets only /login through signed out, so this one page
 * shows the welcome screen, the install guide (for phone browsers and ?invite links), signup, and where Google sends
 * people back (?code=).
 */
export function OnboardingLogin() {
  const [view, setView] = useState<View>({ kind: "loading" });
  // The screens Back returns to, most recent last.
  const [history, setHistory] = useState<View[]>([]);
  const [googleFirst, setGoogleFirst] = useState(false);
  const [next, setNext] = useState("/");
  const [error, setError] = useState<string | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [guide, setGuide] = useState<{ browser: Browser; safari: number | null }>({ browser: "desktop-other", safari: null });
  const focusAfterWelcome = useRef(false);
  const [dir, setDir] = useState<"next" | "prev">();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const hash = new URLSearchParams(location.hash.slice(1));
    const to = safeNext(params.get("next"));
    setNext(to);
    // The browser client trades Google's ?code= for a session as it starts; getSession waits for that.
    createClient()
      .auth.getSession()
      .then(async ({ data }) => {
        if (data.session) {
          savedInviteCode.clear();
          if (params.has("code")) await onboardingStore.logEvent("signed_up", { method: "google" });
          location.replace(await afterSignIn(to, onboardingStore.getState));
          return;
        }
        const linkCode = inviteCodeFromSearch(location.search);
        if (linkCode) savedInviteCode.set(linkCode);
        setInviteCode(linkCode ?? savedInviteCode.get());
        if (params.has("error") || hash.has("error")) setError("Google sign-in didn't finish. Try again, or use your email.");
        const info = { userAgent: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints };
        const device = detectDevice({ ...info, standalone: isStandalone() });
        setGoogleFirst(!detectDevice({ ...info, standalone: false }).startsWith("ios"));
        setGuide({ browser: detectBrowser(info), safari: safariVersion(info.userAgent) });
        const hasOAuthReturn = params.has("code") || params.has("error") || hash.has("error");
        const install =
          device !== "installed" &&
          showInstallScreen({
            device,
            invite: params.has("invite"),
            hasOAuthReturn,
            next: to,
          });
        const installDevice = device !== "installed" && device !== "desktop" ? device : undefined;
        const signup: SignupView = { kind: "signup", installDevice };
        const registration: RegistrationView = install ? { kind: "install", device } : signup;
        setView(skipsWelcome({ hasOAuthReturn, next: to })
          ? registration
          : { kind: "welcome", registration, signIn: { ...signup, signIn: true } });
      });
  }, []);

  useEffect(() => {
    if (!focusAfterWelcome.current) return;
    focusAfterWelcome.current = false;
    const heading = document.querySelector<HTMLHeadingElement>("main h1");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus();
    }
  }, [view]);

  const go = (to: View) => {
    focusAfterWelcome.current = true;
    setDir("next");
    setHistory((h) => [...h, view]);
    setView(to);
  };
  const back = history.length
    ? () => {
        focusAfterWelcome.current = true;
        setDir("prev");
        setView(history[history.length - 1]);
        setHistory((h) => h.slice(0, -1));
      }
    : undefined;

  const installDevice = view.kind === "signup" ? view.installDevice : undefined;

  return (
    <>
      {view.kind === "welcome" ? (
        <>
          <header className="ob-auth-header">
            <OnboardingTextSize />
          </header>
          <WelcomeScreen onStart={() => go(view.registration)} onSignIn={() => go(view.signIn)} />
        </>
      ) : view.kind === "loading" ? (
        <PageSkeleton />
      ) : view.kind === "install" ? (
        // No sliding wrapper: like the welcome screen, its lines rise in on their own.
        <InstallScreen
          key="install"
          device={view.device}
          inviteCode={inviteCode}
          {...guide}
          onBack={back}
          onContinue={() => go({ kind: "signup", installDevice: view.device !== "desktop" ? view.device : undefined })}
        />
      ) : (
        <div key="signup" className="ob-step" data-dir={dir}>
          <SignupScreen
            googleFirst={googleFirst}
            next={next}
            signIn={view.signIn}
            initialError={error}
            inviteCode={inviteCode}
            onBack={back}
            onSwitch={() => setView({ ...view, signIn: !view.signIn })}
            onInstall={installDevice ? () => go({ kind: "install", device: installDevice }) : undefined}
          />
        </div>
      )}
    </>
  );
}
