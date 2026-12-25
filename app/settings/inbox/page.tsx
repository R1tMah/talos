"use client";

import { ScreenHeader } from "@/components/ui";
import { InboxSettings } from "@/components/InboxSettings";
import { useAiOff } from "@/lib/ai/useAiOff";
import { shownUnlessOff } from "@/lib/features/shownUnlessOff";
import { useFeatures } from "@/lib/features/useFeatures";

/** Settings > Inbox updates: Gmail scanning for application emails. Needs Google on and AI on; says so plainly when AI is off. */
export default function InboxSettingsPage() {
  const aiOff = useAiOff() === true;
  const googleOff = !shownUnlessOff(useFeatures(), "google");
  return (
    <main className="screen">
      <ScreenHeader title="Inbox updates" back="/settings/applications" />
      {googleOff ? (
        <p className="muted" style={{ margin: "0 var(--s-4)" }}>Inbox updates are off for this account.</p>
      ) : aiOff ? (
        <p className="muted" style={{ margin: "0 var(--s-4)" }}>
          AI is off, so TALOS can&rsquo;t read application emails, and Inbox updates are paused. Nothing in your inbox is
          read while it&rsquo;s off. The rest of Recruiting works as usual: add jobs by hand, from a link, from a CSV or with the
          Chrome add-on.
        </p>
      ) : (
        <InboxSettings />
      )}
    </main>
  );
}
