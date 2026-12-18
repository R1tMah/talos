"use client";

import "@/app/onboarding/onboarding.css";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { SeasonStep } from "@/components/onboarding/SeasonStep";
import { ScreenHeader } from "@/components/ui";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";

/**
 * Opens the onboarding SeasonStep UI from the TALOS page banner, returning to /tabs on save or
 * cancel. The header is only the back arrow: the form's own "Define your season." heads the page.
 */
export default function NewSeasonPage() {
  const router = useRouter();
  const { state, refresh } = useOnboardingState();
  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  return (
    <main className="screen ob">
      <ScreenHeader back="/tabs" />
      <SeasonStep
        intents={state?.intents ?? []}
        submitLabel="Create season"
        onCancel={() => router.push("/tabs")}
        onDone={() => router.replace("/tabs")}
      />
    </main>
  );
}
