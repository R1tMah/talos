"use client";

import "@/app/onboarding/onboarding.css";
import { useEffect, useState } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { PasswordLogin } from "@/components/PasswordLogin";
import { afterSignIn } from "@/lib/onboarding/afterSignIn";
import { detectDevice, type Device } from "@/lib/onboarding/detectDevice";
import { isStandalone } from "@/lib/onboarding/isStandalone";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { showInstallScreen } from "@/lib/onboarding/showInstallScreen";
import { safeNext } from "@/lib/safeNext";
import { createClient } from "@/utils/supabase/client";
import { InstallScreen } from "./InstallScreen";
import { SignupScreen } from "./SignupScreen";

type View =
  | { kind: "loading" }
  | { kind: "install"; device: Exclude<Device, "installed"> }
  | { kind: "signup"; installDevice?: Exclude<Device, "installed" | "desktop"> }
  | { kind: "password" };

/**
 * /login with onboarding on. The proxy lets only /login through signed out, so this one page
 * is the install guide (for phone browsers and ?invite links), signup, and where Google sends
 * people back (?code=). The owner's password sign-in stays one tap away.
 */
export function OnboardingLogin() {
  const [view, setView] = useState<View>({ kind: "loading" });
  const [googleFirst, setGoogleFirst] = useState(false);
  const [next, setNext] = useState("/");
  const [error, setError] = useState<string | null>(null);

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
          if (params.has("code")) await onboardingStore.logEvent("signed_up", { method: "google" });
          location.replace(await afterSignIn(to, onboardingStore.getState));
          return;
        }
        if (params.has("error") || hash.has("error")) setError("Google sign-in didn't finish. Try again, or use your email.");
        const info = { userAgent: navigator.userAgent, platform: navigator.platform, maxTouchPoints: navigator.maxTouchPoints };
        const device = detectDevice({ ...info, standalone: isStandalone() });
        setGoogleFirst(!detectDevice({ ...info, standalone: false }).startsWith("ios"));
        const install =
          device !== "installed" &&
          showInstallScreen({
            device,
            invite: params.has("invite"),
            hasOAuthReturn: params.has("code") || params.has("error") || hash.has("error"),
            next: to,
          });
        const installDevice = device !== "installed" && device !== "desktop" ? device : undefined;
        setView(install ? { kind: "install", device } : { kind: "signup", installDevice });
      });
  }, []);

  if (view.kind === "loading") return <PageSkeleton />;
  if (view.kind === "password") return <PasswordLogin />;
  if (view.kind === "install") return <InstallScreen device={view.device} onContinue={() => setView({ kind: "signup", installDevice: view.device !== "desktop" ? view.device : undefined })} />;
  const installDevice = view.installDevice;
  return (
    <SignupScreen
      googleFirst={googleFirst}
      next={next}
      initialError={error}
      onPassword={() => setView({ kind: "password" })}
      onInstall={installDevice ? () => setView({ kind: "install", device: installDevice }) : undefined}
    />
  );
}
