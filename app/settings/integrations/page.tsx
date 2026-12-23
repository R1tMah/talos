"use client";

import { FeatureSwitches } from "@/components/FeatureSwitches";
import { SettingsRow } from "@/components/SettingsRow";
import { ScreenHeader } from "@/components/ui";
import { useAiOff } from "@/lib/ai/useAiOff";
import { integrationStatus } from "@/lib/integrations/integrationStatus";
import { useIntegrationFacts } from "@/lib/integrations/useIntegrationFacts";
import { useIsOwner } from "@/lib/useIsOwner";

/**
 * Settings > Integrations: the optional ways to connect Talos to other apps. Claude or Gemini
 * waits until AI is known to be on (the connector refuses an account whose AI is off); Google
 * and Plaid are owner-only switches.
 */
export default function IntegrationsSettingsPage() {
  const aiOff = useAiOff();
  const owner = useIsOwner();
  const status = integrationStatus(useIntegrationFacts());

  return (
    <main className="screen">
      <ScreenHeader title="Integrations" back={owner ? "/settings/advanced" : "/settings"} />
      <p className="faint" style={{ fontSize: "var(--t-sm)", margin: "0 var(--s-4)" }}>
        All optional. Everything works in Talos on its own.
      </p>
      <div className="card list">
        {aiOff === false && (
          <SettingsRow label="Log from Claude or Gemini" value={status.connector ? "Connected" : undefined} href="/settings/integrations/claude" />
        )}
        <SettingsRow label="Chrome add-on for job applications" value={status.extension ? "Connected" : undefined} href="/settings/extension" />
        {owner === true && <FeatureSwitches only={["google", "plaid"]} />}
      </div>
    </main>
  );
}
