"use client";

import { useState } from "react";
import { announceFeatures } from "@/lib/features/announceFeatures";
import { FEATURES, OWNER_ONLY_FEATURES, type Feature } from "@/lib/features/Feature";
import { useFeatures } from "@/lib/features/useFeatures";
import { useIsOwner } from "@/lib/useIsOwner";
import { createClient } from "@/utils/supabase/client";

const LABELS: Record<Feature, string> = {
  google: "Google (Inbox scan, Calendar, emails)",
  plaid: "Plaid (Finances)",
  portfolio: "Portfolio",
  custom_tools: "Custom tools",
};

/**
 * The account's feature switches (public.user_features). Google is the user's to flip. Plaid,
 * Portfolio and Custom tools are owner-only (the database refuses them for anyone else), so
 * only the owner sees them, and not until is_owner() has answered.
 */
export function FeatureSwitches() {
  const on = useFeatures();
  const owner = useIsOwner();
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
      {FEATURES.filter((f) => owner === true || !OWNER_ONLY_FEATURES.includes(f)).map((f) => (
        <div key={f} className="row">
          <span className="row-label">{LABELS[f]}</span>
          <button
            type="button" role="switch" className="switch" aria-checked={on?.has(f) ?? false} aria-label={LABELS[f]}
            disabled={on === null} onClick={() => flip(f)}
          />
        </div>
      ))}
      {error && (
        <p role="alert" className="row" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
          {error}
        </p>
      )}
    </>
  );
}
