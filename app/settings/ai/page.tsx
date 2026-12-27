"use client";

import Link from "next/link";
import { useState } from "react";
import { AdvancedSettingsHeader } from "@/components/AdvancedSettingsHeader";
import { AI_SETTING_ABOUT } from "@/lib/ai/AI_SETTING_ABOUT";
import { switchMyAi } from "@/lib/ai/switchMyAi";
import { useAiOff } from "@/lib/ai/useAiOff";
import { useIsOwner } from "@/lib/useIsOwner";

/**
 * Settings > AI: a person's own choice to use Talos with or without AI. The owner's AI never goes
 * off (account_access_not_owner), so the owner gets no switch here.
 */
export default function AiSettingsPage() {
  const owner = useIsOwner();
  const off = useAiOff();
  const [busy, setBusy] = useState(false);

  if (owner) {
    return (
      <main className="screen">
        <AdvancedSettingsHeader title="AI" />
        <div className="card pad">
          <p style={{ margin: 0 }}>
            Your own AI always stays on. Each person can turn theirs off here, and you can see or change it in{" "}
            <Link href="/settings/people">People</Link>.
          </p>
        </div>
      </main>
    );
  }

  const flip = async () => {
    if (off === null) return;
    setBusy(true);
    await switchMyAi(off);
    setBusy(false);
  };

  return (
    <main className="screen">
      <AdvancedSettingsHeader title="AI" />
      <div className="card list">
        <div className="row">
          <span className="row-label">Use AI</span>
          <button
            type="button" role="switch" className="switch" aria-checked={off === false} aria-label="Use AI"
            disabled={off === null || busy || owner === null} onClick={flip}
          />
        </div>
      </div>
      <div className="card pad">
        {off !== null && <p style={{ margin: 0 }}>{off ? AI_SETTING_ABOUT.off : AI_SETTING_ABOUT.on}</p>}
        {off === false && <p className="muted" style={{ margin: "var(--s-2) 0 0" }}>{AI_SETTING_ABOUT.offWould}</p>}
        <p className="muted" style={{ margin: "var(--s-2) 0 0" }}>{AI_SETTING_ABOUT.back}</p>
      </div>
    </main>
  );
}
