"use client";

import Link from "next/link";
import { useState } from "react";
import { IconX } from "@/components/Icons";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { showToast } from "@/lib/undo";

/**
 * High-contrast banner on the TALOS page inviting users past their first log with zero seasons
 * to start one. Tapping opens the existing SeasonStep flow; "Later" persists dismissal on the
 * onboarding row.
 */
export function SeasonBanner({ onDismissed }: { onDismissed: () => void | Promise<unknown> }) {
  const [busy, setBusy] = useState(false);

  const dismiss = async () => {
    setBusy(true);
    try {
      await onboardingStore.dismissSeasonBanner(true);
      await onDismissed();
      onboardingStore.logEvent("season_banner", { action: "dismissed" });
    } catch {
      setBusy(false);
      showToast({ text: "Couldn't dismiss. Try again.", tone: "error" });
    }
  };

  const tap = () => {
    onboardingStore.logEvent("season_banner", { action: "tapped" });
  };

  return (
    <section className="card season-banner" aria-label="Create your season">
      <div className="season-banner-top">
        <Link prefetch={false} href="/tabs/long-term/new" className="season-banner-copy" onClick={tap}>
          <span className="season-banner-title">Life happens in seasons.</span>
          <span className="season-banner-sub">Each chapter of your life has its own priorities. Write down what matters now, then add dated reflections as things unfold. Start with guided goals or write freely.</span>
        </Link>
        <button
          type="button"
          className="season-banner-dismiss"
          aria-label="Dismiss season banner"
          onClick={dismiss}
          disabled={busy}
        >
          <span>Later</span>
          <IconX size={16} />
        </button>
      </div>
      <Link prefetch={false} href="/tabs/long-term/new" className="btn btn-primary btn-block season-banner-cta" onClick={tap}>
        Start a season
      </Link>
    </section>
  );
}
