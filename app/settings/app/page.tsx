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
  const [contextCopy, setContextCopy] = useState<{ part: "general" | "all"; label: "Copying…" | "Copied" | "Failed" } | null>(null);

  const copyAppContext = async (part: "general" | "all") => {
    setContextCopy({ part, label: "Copying…" });
    try {
      await copyPromise(buildAppContext(part));
      setContextCopy({ part, label: "Copied" });
    } catch {
      setContextCopy({ part, label: "Failed" });
    }
    setTimeout(() => setContextCopy(null), 2000);
  };

  const copyRow = (part: "general" | "all", label: string, value: string) => {
    const status = contextCopy?.part === part ? contextCopy.label : "";
    return (
      <button type="button" className="row" onClick={() => copyAppContext(part)}>
        <span className="row-label">{label}</span>
        <span className="row-value" style={{ color: status === "Failed" ? "var(--danger)" : status ? "var(--accent)" : undefined }}>
          {status || value}
        </span>
      </button>
    );
  };

  return (
    <main className="screen">
      <ScreenHeader title="Talos" back="/settings" />
      <div className="card list">
        {FLAGS.onboarding && <SettingsRow label="Setup checklist" href="/settings/setup" />}
        {owner && copyRow("general", "Copy general context", "For planning chats")}
        {owner && copyRow("all", "Copy app context", "General + Technical")}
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
