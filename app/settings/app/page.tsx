"use client";

import { SettingsRow } from "@/components/SettingsRow";
import { ScreenHeader } from "@/components/ui";
import { shownUnlessOff } from "@/lib/features/shownUnlessOff";
import { useFeatures } from "@/lib/features/useFeatures";
import { FLAGS } from "@/lib/flags";
import { useIsOwner } from "@/lib/useIsOwner";

/** Settings > Talos: app setup, Dashboard cards, custom tools, and owner administration links. */
export default function TalosAppSettingsPage() {
  const owner = useIsOwner();
  const features = useFeatures();
  return (
    <main className="screen">
      <ScreenHeader title="Talos" back="/settings" />
      <div className="card list">
        {FLAGS.onboarding && <SettingsRow label="Setup checklist" href="/settings/setup" />}
        <SettingsRow label="Dashboard cards" href="/settings/cards" />
        {owner && <SettingsRow label="Talos Improvements" href="/settings/talos" />}
        {shownUnlessOff(features, "custom_tools") && <SettingsRow label="Custom tools" href="/settings/custom-tools" />}
        {owner && <SettingsRow label="Errors" href="/settings/errors" />}
        {owner && <SettingsRow label="Users" href="/settings/users" />}
        {owner && <SettingsRow label="Beta candidates" href="/settings/beta-candidates" />}
        {FLAGS.onboarding && owner && <SettingsRow label="Invites" href="/settings/invites" />}
        {FLAGS.onboarding && owner && <SettingsRow label="Preview onboarding" href="/onboarding/preview" />}
      </div>
    </main>
  );
}
