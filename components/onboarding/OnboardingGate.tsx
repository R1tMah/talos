"use client";

import "@/app/onboarding/onboarding.css";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { IconX } from "@/components/Icons";
import { useAiOff } from "@/lib/ai/useAiOff";
import { FLAGS } from "@/lib/flags";
import { checklistCardShown } from "@/lib/onboarding/checklistCardShown";
import { deviceKind } from "@/lib/onboarding/deviceKind";
import { onboardingRedirect } from "@/lib/onboarding/onboardingRedirect";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { secondPathOffer } from "@/lib/onboarding/secondPathOffer";
import type { DeviceKind, LogPath } from "@/lib/onboarding/types";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";
import { SetupChecklistCard } from "./SetupChecklistCard";

// Signed-out pages: no user, so nothing to look up.
const SIGNED_OUT = ["/login", "/privacy", "/terms"];

/**
 * Onboarding's hold on the rest of the app, mounted once in the root layout. Renders nothing
 * unless the onboarding flag is on. It sends a reopened app to the current step, points back
 * to setup from other screens while incomplete, on day 2 or 3 offers the other logging path
 * once, and on the device that didn't run setup, lists what's left there.
 */
export function OnboardingGate() {
  const path = usePathname();
  const router = useRouter();
  const enabled = FLAGS.onboarding && !SIGNED_OUT.includes(path) && !path.startsWith("/oauth");
  const { state, refresh } = useOnboardingState(enabled);
  const aiOff = useAiOff();
  const [offer, setOffer] = useState<LogPath | null>(null);
  const offered = useRef(false);
  const [kind, setKind] = useState<DeviceKind | null>(null);
  useEffect(() => setKind(deviceKind(navigator)), []);

  const target = enabled && state ? onboardingRedirect(state, path) : null;
  useEffect(() => {
    if (target) router.replace(target);
  }, [target, router]);

  // The banner's once: marked shown the moment it first appears, and kept up for this visit.
  useEffect(() => {
    // Until whether AI is on is known: the connector may not be offered.
    if (!enabled || !state || !kind || aiOff === null || offered.current || path !== "/tabs") return;
    // One card at a time: on a phone, wait until the home setup checklist is done or dismissed.
    if (kind === "phone" && checklistCardShown(state, kind)) return;
    const o = secondPathOffer(state, new Date(), aiOff);
    if (!o) return;
    offered.current = true;
    setOffer(o);
    // Best effort: if it doesn't save, the banner shows once more next visit.
    onboardingStore.setBanner("shown").catch(() => {});
    onboardingStore.logEvent("second_path_banner", { action: "shown", offer: o });
  }, [enabled, state, path, kind, aiOff]);

  if (!enabled || !state || target) return null;

  if (state.step !== "done" && state.step !== "first_log" && state.step !== "install" && state.step !== "signup" && !path.startsWith("/onboarding")) {
    return (
      <div className="card ob-pill">
        <span>You&rsquo;re partway through setting up Talos.</span>
        <Link href="/onboarding" className="ob-link">
          Back to setup
        </Link>
      </div>
    );
  }

  // Computer setup lives in Settings (DesktopSetupSuggestion + Settings tab dot), never floating over Chat.
  const checklist = path === "/tabs" && kind === "phone" && checklistCardShown(state, kind) && (
    <SetupChecklistCard state={state} kind={kind} onChange={refresh} />
  );

  if (offer && path === "/tabs") {
    const close = (action: "dismissed" | "tapped") => {
      setOffer(null);
      onboardingStore.setBanner("dismissed").catch(() => {});
      onboardingStore.logEvent("second_path_banner", { action, offer });
    };
    return (
      <>
        {checklist}
        <div className="card ob-pill" role="status">
          <span>{offer === "connector" ? "You can also log from Claude or Gemini." : "You can also log directly in the app."}</span>
          {offer === "connector" ? (
            <Link href="/onboarding/connector" className="ob-link" onClick={() => close("tapped")}>
              Set it up
            </Link>
          ) : (
            <Link href="/chat" className="ob-link" onClick={() => close("tapped")}>
              Open {aiOff ? "Quick log" : "Chat"}
            </Link>
          )}
          <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => close("dismissed")}>
            <IconX size={16} />
          </button>
        </div>
      </>
    );
  }

  return checklist || null;
}
