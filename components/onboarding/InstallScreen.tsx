"use client";

import { useEffect, useState, type ReactNode } from "react";
import { IconArrowDown, IconShare } from "@/components/Icons";
import { TalosAvatar } from "@/components/TalosAvatar";
import type { Device } from "@/lib/onboarding/detectDevice";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { LoginBack } from "./LoginBack";

/** Chrome's install prompt event; not in TypeScript's DOM types. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const PlusSquare = (
  <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" aria-hidden>
    <rect x="4" y="4" width="16" height="16" rx="4" />
    <path d="M12 8.5v7M8.5 12h7" />
  </svg>
);

const Dots = (
  <svg width={22} height={22} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <circle cx="12" cy="5.5" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="12" cy="18.5" r="1.8" />
  </svg>
);

const Lines = (
  <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" aria-hidden>
    <path d="M5 7h14M5 12h14M5 17h14" />
  </svg>
);

const AppTile = <span className="ob-step-icon app" aria-hidden>T</span>;

/**
 * The invite link's page: its one job is getting Talos onto the Home Screen. Only this
 * device's steps are shown. `onContinue` goes on to signup in this browser.
 */
export function InstallScreen({ device, onContinue, onBack }: { device: Exclude<Device, "installed">; onContinue: () => void; onBack?: () => void }) {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    onboardingStore.logEvent("install_page_viewed", { device });
  }, [device]);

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

  const install = async () => {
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

  const step = (icon: ReactNode, text: ReactNode) => (
    <li>
      <span className="ob-step-icon">{icon}</span>
      <span>{text}</span>
    </li>
  );

  return (
    <main className="screen ob">
      <div className="ob-hero">
        {onBack && <LoginBack onBack={onBack} />}
        <TalosAvatar size={64} />
        <h1>Get Talos</h1>
        <p>
          {device === "desktop"
            ? "Talos is built for your phone. On a computer, installing is optional."
            : "Add Talos to your home screen first, then open it from there so you only sign in once."}
        </p>
      </div>

      {installed ? (
        <section className="card ob-card">
          <h2>Installed</h2>
          <p className="ob-note">Open Talos from your home screen or app list to sign up. You can close this tab.</p>
        </section>
      ) : device === "ios-safari" ? (
        <section className="card ob-card">
          <ol className="ob-steps">
            {step(Lines, <>In Safari, tap the <b>3 lines</b>.</>)}
            {step(<IconShare size={22} />, <>Tap <b>Share</b>, then <b>Add to Home Screen</b>, then <b>Add</b>.</>)}
            {step(AppTile, <>Open <b>Talos</b> from your Home Screen and sign up there.</>)}
          </ol>
          <span className="ob-share-hint" aria-hidden>
            <IconArrowDown size={28} />
          </span>
        </section>
      ) : device === "ios-other" ? (
        <section className="card ob-card">
          <h2>Open this page in Safari</h2>
          <p className="ob-note">On iPhone, apps are added to the Home Screen from Safari. Copy the link, then paste it into Safari.</p>
          <div className="ob-actions">
            <button type="button" className="btn btn-primary btn-block" onClick={copy}>
              {copied ? "Copied. Now paste it in Safari" : "Copy link"}
            </button>
          </div>
        </section>
      ) : device === "android" ? (
        <section className="card ob-card">
          {prompt ? (
            <div className="ob-actions">
              <button type="button" className="btn btn-primary btn-block" onClick={install}>
                Install Talos
              </button>
              <p className="ob-note">Then open Talos from your home screen.</p>
            </div>
          ) : (
            <ol className="ob-steps">
              {step(Dots, <>Tap the <b>⋮</b> menu in Chrome.</>)}
              {step(PlusSquare, <>Tap <b>Install app</b> (or <b>Add to Home screen</b>).</>)}
              {step(AppTile, <>Open <b>Talos</b> from your home screen and sign up there.</>)}
            </ol>
          )}
        </section>
      ) : (
        <section className="card ob-card">
          <div className="ob-actions">
            <button type="button" className="btn btn-primary btn-block" onClick={onContinue}>
              Continue in the browser
            </button>
            {prompt && (
              <button type="button" className="btn btn-block" onClick={install}>
                Install as an app
              </button>
            )}
          </div>
        </section>
      )}

      {(device !== "desktop" || installed) && (
        <button type="button" className="ob-link ob-bypass" onClick={onContinue}>
          Continue in the browser instead
        </button>
      )}
    </main>
  );
}
