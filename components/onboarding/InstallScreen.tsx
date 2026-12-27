"use client";

import { useEffect, useState } from "react";
import type { Browser } from "@/lib/onboarding/detectBrowser";
import type { Device } from "@/lib/onboarding/detectDevice";
import { installSteps } from "@/lib/onboarding/installSteps";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { useLeave } from "@/lib/onboarding/useLeave";
import { InstallStepIcon } from "./InstallStepIcon";
import { LoginBack } from "./LoginBack";
import install from "./installScreen.module.css";
import styles from "./welcomeScreen.module.css";

/** Chrome's install prompt event; not in TypeScript's DOM types. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const bold = (text: string) => text.split(/\*\*(.+?)\*\*/).map((part, i) => (i % 2 ? <b key={i}>{part}</b> : part));

/**
 * The welcome screen's next page: why Talos belongs on the Home Screen, and this browser's
 * steps to put it there. `onContinue` goes on to signup in this browser instead. A personal
 * invite link's code is shown too: a Home Screen app on iPhone opens with none of this
 * browser's storage, so signing up there with another email means typing it.
 */
export function InstallScreen({ device, inviteCode, browser, safari, onContinue, onBack }: {
  device: Exclude<Device, "installed">;
  inviteCode?: string | null;
  browser: Browser;
  safari: number | null;
  onContinue: () => void;
  onBack?: () => void;
}) {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [copied, setCopied] = useState(false);
  const { leaving, leave } = useLeave();

  useEffect(() => {
    onboardingStore.logEvent("install_page_viewed", { device, browser });
  }, [device, browser]);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // keeps Chrome's own mini-infobar away, so the button below is the one way in
      setPrompt(e as InstallPromptEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const installNow = async () => {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    setPrompt(null);
    if (outcome === "accepted") setInstalled(true);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const phone = device !== "desktop";
  const ios = device.startsWith("ios");
  const steps = installSteps(browser, safari);

  return (
    <main className={`${styles.screen} ${install.screen}`} data-leaving={leaving ? "" : undefined}>
      {onBack && (
        <div className={install.back}>
          <LoginBack onBack={() => leave(onBack)} />
        </div>
      )}
      <div className={styles.content}>
        <p className={styles.brand}>TALOS</p>
        <h1>{phone ? "Put TALOS on your Home Screen." : "Install TALOS on this computer."}</h1>
        <div className={styles.copy}>
          {phone ? (
            <>
              <p>It gets its own icon and opens full screen, like an app. Sign up there, and you only sign in once.</p>
              <p>{ios ? "On iPhone and iPad, notifications only work from the Home Screen." : "It can send notifications too, if you turn them on."}</p>
            </>
          ) : (
            <>
              <p>It opens in its own window, from the Dock or taskbar.</p>
              <p>TALOS is built for your phone, so on a computer this is optional.</p>
            </>
          )}
          {inviteCode && (
            <p>
              Your invite code is <b className="num">{inviteCode}</b>. Keep it: if you sign up with a different email than the one you were invited with, you&rsquo;ll need it.
            </p>
          )}
        </div>

        <section className={install.how} aria-label="How to install">
          {installed ? (
            <p className={install.done}>
              <b>Installed.</b> Open Talos from your {phone ? "home screen" : "Dock or app list"} to sign up. You can close this tab.
            </p>
          ) : prompt ? (
            <button type="button" className={`btn btn-primary ${install.prompt}`} onClick={installNow}>
              Install Talos
            </button>
          ) : steps.length ? (
            <ol className="ob-steps">
              {steps.map((s, i) => (
                <li key={i}>
                  <InstallStepIcon icon={s.icon} />
                  <span>
                    {bold(s.text)}
                    {s.copy && (
                      <button type="button" className={install.copy} onClick={copy}>
                        {copied ? "Copied" : "Copy link"}
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className={install.done}>This browser can't install Talos. It works just as well here, or open it in Chrome, Edge or Safari to install it.</p>
          )}
        </section>

        <div className={styles.actions}>
          <button type="button" className={phone && !installed ? "btn" : "btn btn-primary"} onClick={() => leave(onContinue)}>
            Continue in the browser
          </button>
          {phone && !installed && (
            <p className={install.tradeoff}>
              {ios
                ? "You can add it later from the setup checklist. Until then, there are no notifications."
                : "You can install it later from the setup checklist."}
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
