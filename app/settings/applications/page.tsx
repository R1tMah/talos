"use client";

import { SettingsRow } from "@/components/SettingsRow";
import { AdvancedSettingsHeader } from "@/components/AdvancedSettingsHeader";
import { useAiOff } from "@/lib/ai/useAiOff";
import { shownUnlessOff } from "@/lib/features/shownUnlessOff";
import { useFeatures } from "@/lib/features/useFeatures";

/** Settings > Applications: inbox updates (owner with Google + AI), resumes, and the Chrome add-on (also in Integrations). */
export default function ApplicationsSettingsPage() {
  const features = useFeatures();
  const aiOff = useAiOff() === true;

  return (
    <main className="screen">
      <AdvancedSettingsHeader title="Applications" />
      <div className="card list">
        {!aiOff && shownUnlessOff(features, "google") && <SettingsRow label="Inbox updates" href="/settings/inbox" />}
        <SettingsRow label="Resumes" href="/settings/resumes" />
        <SettingsRow label="Chrome add-on" href="/settings/extension?from=applications" />
      </div>
    </main>
  );
}
