"use client";

import { useState } from "react";
import { SettingsRow } from "@/components/SettingsRow";
import { ScreenHeader } from "@/components/ui";
import { buildAppContext } from "@/lib/buildAppContext";
import { copyPromise } from "@/lib/copyPromise";
import { shownUnlessOff } from "@/lib/features/shownUnlessOff";
import { useFeatures } from "@/lib/features/useFeatures";
import { FLAGS } from "@/lib/flags";
import { useIsOwner } from "@/lib/useIsOwner";

/** Settings > Talos: app setup, Dashboard cards, custom tools, and owner administration links. */
export default function TalosAppSettingsPage() {
  const owner = useIsOwner();
  const features = useFeatures();
  const [contextCopy, setContextCopy] = useState<"" | "Copying…" | "Copied" | "Failed">("");

  const copyAppContext = async () => {
    setContextCopy("Copying…");
    try {
      await copyPromise(buildAppContext());
      setContextCopy("Copied");
    } catch {
      setContextCopy("Failed");
    }
    setTimeout(() => setContextCopy(""), 2000);
  };

  return (
    <main className="screen">
      <ScreenHeader title="Talos" back="/settings" />
      <div className="card list">
        {FLAGS.onboarding && <SettingsRow label="Setup checklist" href="/settings/setup" />}
        {owner && <SettingsRow label="About Talos" href="/settings/about" />}
        {owner && (
          <button type="button" className="row" onClick={copyAppContext}>
            <span className="row-label">Copy app context</span>
            <span className="row-value" style={{ color: contextCopy === "Failed" ? "var(--danger)" : contextCopy ? "var(--accent)" : undefined }}>
              {contextCopy || "General + Technical"}
            </span>
          </button>
        )}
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
