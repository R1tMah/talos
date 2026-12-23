"use client";

import { useState } from "react";
import { OwnerAdvancedSettingsRows } from "@/components/OwnerAdvancedSettingsRows";
import { FormSheet } from "@/components/FormSheet";
import { SettingsRow } from "@/components/SettingsRow";
import { SettingsScreen } from "@/components/SettingsScreen";
import { settingsApi } from "@/lib/settingsData";
import { useIsOwner } from "@/lib/useIsOwner";

/** Settings > Advanced: auto-save threshold, timezone, Chat history, API usage, and About (non-owners). */
export default function AdvancedSettingsPage() {
  const [edit, setEdit] = useState<"confidence" | "timezone" | null>(null);
  const owner = useIsOwner();

  return (
    <SettingsScreen
      title="Advanced"
      onBeforeSave={() => setEdit(null)}
      directory={owner === true ? (data) => <OwnerAdvancedSettingsRows data={data} /> : undefined}
    >
      {({ data, run }) => (
        <>
          <div className="card list">
            <SettingsRow label="Auto-save confidence" value={data.confidence.toFixed(2)} onClick={() => setEdit("confidence")} />
            <SettingsRow label="Timezone" value={data.timezone} onClick={() => setEdit("timezone")} />
            <SettingsRow label="Chat history" href="/settings/chat-history" />
            <SettingsRow label="API usage" href="/settings/api-usage" />
            {owner === false && <SettingsRow label="About Talos" href="/settings/about" />}
          </div>

          {edit === "confidence" && (
            <FormSheet
              title="Auto-save confidence"
              confirm
              fields={[{ name: "confidence", label: "0.50 to 0.99. Below it, chat asks before saving.", type: "number", full: true }]}
              initial={{ confidence: data.confidence }}
              validate={(v) =>
                typeof v.confidence !== "number" || v.confidence < 0.5 || v.confidence > 0.99 ? "Use a number from 0.50 to 0.99." : null
              }
              onClose={() => setEdit(null)}
              onSubmit={(v) => run(settingsApi.update({ confidence_threshold: v.confidence as number }), "Confidence saved.")}
            />
          )}
          {edit === "timezone" && (
            <FormSheet
              title="Timezone"
              confirm
              fields={[{ name: "timezone", label: "IANA name, e.g. America/New_York", full: true }]}
              initial={{ timezone: data.timezone }}
              validate={(v) => (!String(v.timezone ?? "").trim() ? "Timezone is required." : null)}
              onClose={() => setEdit(null)}
              onSubmit={(v) => run(settingsApi.update({ timezone: String(v.timezone).trim() }), "Timezone saved.")}
            />
          )}
        </>
      )}
    </SettingsScreen>
  );
}
