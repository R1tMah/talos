"use client";

import { ScreenHeader } from "@/components/ui";
import { WeeklyEmailSettings } from "@/components/WeeklyEmailSettings";
import { shownUnlessOff } from "@/lib/features/shownUnlessOff";
import { useFeatures } from "@/lib/features/useFeatures";

/** Settings > Weekly email: on/off, when it goes out, what's in it, a preview and a test send. */
export default function WeeklyEmailPage() {
  const googleOff = !shownUnlessOff(useFeatures(), "google");
  return (
    <main className="screen">
      <ScreenHeader title="Weekly email" back="/settings" />
      {googleOff ? <p className="muted" style={{ margin: "0 var(--s-4)" }}>Weekly email isn&rsquo;t available for this account.</p> : <WeeklyEmailSettings />}
    </main>
  );
}
