"use client";

import { ScreenHeader } from "@/components/ui";
import { InboxSettings } from "@/components/InboxSettings";
import { useAiOff } from "@/lib/ai/useAiOff";

/** Settings > Inbox updates: Gmail scanning for application emails. Claude labels them, so not while the user's AI is off. */
export default function InboxSettingsPage() {
  const aiOff = useAiOff() === true;
  return (
    <main className="screen">
      <ScreenHeader title="Inbox updates" back="/settings" />
      {aiOff ? <p className="muted" style={{ margin: "0 var(--s-4)" }}>Inbox updates are off for this account.</p> : <InboxSettings />}
    </main>
  );
}
