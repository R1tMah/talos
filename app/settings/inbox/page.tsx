"use client";

import { ScreenHeader } from "@/components/ui";
import { InboxSettings } from "@/components/InboxSettings";
import { useAiOff } from "@/lib/ai/useAiOff";
import { shownUnlessOff } from "@/lib/features/shownUnlessOff";
import { useFeatures } from "@/lib/features/useFeatures";

/** Settings > Inbox updates: Gmail scanning for application emails. Needs Google on and AI on. */
export default function InboxSettingsPage() {
  const aiOff = useAiOff() === true;
  const googleOff = !shownUnlessOff(useFeatures(), "google");
  return (
    <main className="screen">
      <ScreenHeader title="Inbox updates" back="/settings/applications" />
      {aiOff || googleOff ? <p className="muted" style={{ margin: "0 var(--s-4)" }}>Inbox updates are off for this account.</p> : <InboxSettings />}
    </main>
  );
}
