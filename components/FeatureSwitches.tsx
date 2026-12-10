"use client";

import { useState } from "react";
import { announceFeatures } from "@/lib/features/announceFeatures";
import { FEATURES, OWNER_ONLY_FEATURES, type Feature } from "@/lib/features/Feature";
import { useFeatures } from "@/lib/features/useFeatures";
import { createClient } from "@/utils/supabase/client";

const LABELS: Record<Feature, string> = {
  google: "Google (Inbox scan, Calendar, emails)",
  plaid: "Plaid (Finances)",
  portfolio: "Portfolio",
  custom_tools: "Custom tools",
};

/**
 * The account's feature switches (public.user_features). Google and Plaid are the user's to
 * flip; Portfolio and Custom tools are owner-only, so they're shown but not tappable.
 */
export function FeatureSwitches() {
  const on = useFeatures();
  const [error, setError] = useState<string | null>(null);

  const flip = async (f: Feature) => {
    setError(null);
    const { data, error: e } = await createClient().rpc("set_feature", { p_feature: f, p_on: !on?.has(f) });
    const out = data as { status?: string; detail?: string } | null;
    if (e || out?.status !== "saved") setError(out?.detail ?? "Failed");
    announceFeatures();
  };

  return (
    <>
      {FEATURES.map((f) => {
        const ownerOnly = OWNER_ONLY_FEATURES.includes(f);
        return (
          <div key={f} className="row">
            <span className="row-label">{LABELS[f]}</span>
            <button
              type="button" role="switch" className="switch" aria-checked={on?.has(f) ?? false} aria-label={LABELS[f]}
              disabled={on === null || ownerOnly} title={ownerOnly ? "Owner only" : undefined} onClick={() => flip(f)}
            />
          </div>
        );
      })}
      {error && (
        <p role="alert" className="row" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
          {error}
        </p>
      )}
    </>
  );
}
