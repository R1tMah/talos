"use client";

import "@/app/onboarding/onboarding.css";
import { useRouter } from "next/navigation";
import { use, useEffect } from "react";
import { SeasonStep } from "@/components/onboarding/SeasonStep";
import { ScreenHeader } from "@/components/ui";
import { UnlockToWrite } from "@/components/UnlockToWrite";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";

/**
 * Starts a new season with onboarding's season form, beside any seasons already there. Seasons
 * opens it with `?from=seasons` and gets the user back there; Home's banner and link get /tabs.
 * `?rewrite=<season id>` (the end-of-season recap's "Start the next season") fills the form with
 * that season's name and plan to rewrite.
 * The header is only the back arrow: the form's own "Define your season." heads the page.
 */
export default function NewSeasonPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const params = use(searchParams);
  const back = params.from === "seasons" ? "/tabs/long-term" : "/tabs";
  const router = useRouter();
  const { state, refresh } = useOnboardingState();
  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  return (
    <main className="screen ob">
      <ScreenHeader back={back} />
      <UnlockToWrite what="a season">
        <SeasonStep
          adds
          rewrite={typeof params.rewrite === "string" ? params.rewrite : undefined}
          intents={state?.intents ?? []}
          submitLabel="Create season"
          onCancel={() => router.push(back)}
          onDone={() => router.replace(back)}
        />
      </UnlockToWrite>
    </main>
  );
}
