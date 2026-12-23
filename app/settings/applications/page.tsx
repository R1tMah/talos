"use client";

import { useState } from "react";
import { SettingsRow } from "@/components/SettingsRow";
import { AdvancedSettingsHeader } from "@/components/AdvancedSettingsHeader";
import { OwnerListSheet } from "@/components/OwnerListSheet";
import { useAiOff } from "@/lib/ai/useAiOff";
import { shownUnlessOff } from "@/lib/features/shownUnlessOff";
import { useFeatures } from "@/lib/features/useFeatures";
import { useOwnerList } from "@/lib/useOwnerList";

/** Settings > Applications: statuses and their stages, inbox updates (owner with Google + AI), resumes, and the Chrome add-on (also in Integrations). */
export default function ApplicationsSettingsPage() {
  const features = useFeatures();
  const aiOff = useAiOff() === true;
  const { list: statuses } = useOwnerList("status");
  const [editStatuses, setEditStatuses] = useState(false);

  return (
    <main className="screen">
      <AdvancedSettingsHeader title="Applications" />
      <div className="card list">
        <SettingsRow label="Statuses and stages" onClick={() => setEditStatuses(true)} />
        {!aiOff && shownUnlessOff(features, "google") && <SettingsRow label="Inbox updates" href="/settings/inbox" />}
        <SettingsRow label="Resumes" href="/settings/resumes" />
        <SettingsRow label="Chrome add-on" href="/settings/extension?from=applications" />
      </div>
      {editStatuses && <OwnerListSheet kind="status" list={statuses} onClose={() => setEditStatuses(false)} />}
    </main>
  );
}
