"use client";

import { useEffect, useState } from "react";
import { FLAGS } from "@/lib/flags";
import { useOnboardingState } from "@/lib/onboarding/useOnboardingState";
import { createClient } from "@/utils/supabase/client";
import type { IntegrationFacts } from "./IntegrationFacts";

/**
 * Reads what's connected, without saving anything (unlike useChecklistFacts, which also ticks
 * the checklist): these screens only show status. `enabled` false reads nothing.
 */
export function useIntegrationFacts(enabled = true): IntegrationFacts {
  const { state } = useOnboardingState(enabled && FLAGS.onboarding);
  const [seen, setSeen] = useState<Omit<IntegrationFacts, "saved">>({ extensionToken: null, connectorUsed: null });

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    const db = createClient();
    const any = (q: PromiseLike<{ data: unknown[] | null; error: unknown }>) =>
      Promise.resolve(q).then(({ data, error }) => (error ? null : (data?.length ?? 0) > 0), () => null);
    Promise.all([
      any(db.from("extension_tokens").select("id").is("revoked_at", null).limit(1)),
      any(db.from("actions").select("id").not("source_text", "is", null).limit(1)),
    ]).then(([extensionToken, connectorUsed]) => {
      if (live) setSeen({ extensionToken, connectorUsed });
    });
    return () => {
      live = false;
    };
  }, [enabled]);

  return { saved: state?.checklistDone ?? [], ...seen };
}
