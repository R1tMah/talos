"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { HealthBranch } from "@/components/health/HealthBranch";
import { LoadFailed } from "@/components/LoadFailed";
import { PageSkeleton } from "@/components/Skeleton";
import { ScreenHeader } from "@/components/ui";
import { useArchivedTabs } from "@/lib/archivedTabs";
import type { HealthSetup } from "@/lib/health/HealthSetup";
import { readHealthSetup } from "@/lib/health/readHealthSetup";
import { saveHealthSetup } from "@/lib/health/saveHealthSetup";
import { tabsOn } from "@/lib/onboarding/tabsOn";

/**
 * Settings > Health setup: onboarding's health setup screens, outside onboarding, opened on the
 * saved answers, for anyone who chose Configure later or Skip there, wasn't shown it, or wants to
 * change it. Targets still save through set_targets, so Settings > Targets and Undo see them.
 */
export default function HealthSetupSettingsPage() {
  const router = useRouter();
  const [setup, setSetup] = useState<HealthSetup | null>(null);
  const { archived, failed, reload } = useArchivedTabs();

  useEffect(() => {
    readHealthSetup().then(setSetup);
  }, []);

  if (!archived && failed) {
    return (
      <main className="screen">
        <ScreenHeader title="Health setup" back="/settings" />
        <LoadFailed onRetry={reload} />
      </main>
    );
  }
  if (!setup || !archived) return <PageSkeleton />;
  return (
    <main className="screen">
      <ScreenHeader title="Health setup" back="/settings" />
      <HealthBranch
        setup={setup}
        tabsOn={tabsOn([...archived])}
        save={saveHealthSetup}
        onboarding={false}
        onDone={() => router.push("/settings")}
        onExitBack={() => router.push("/settings")}
      />
    </main>
  );
}
