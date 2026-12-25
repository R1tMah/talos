"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { extensionOfferShown } from "@/lib/extension/extensionOfferShown";
import { useIntegrationFacts } from "@/lib/integrations/useIntegrationFacts";
import { deviceKind } from "@/lib/onboarding/deviceKind";
import type { DeviceKind } from "@/lib/onboarding/types";

/**
 * A quiet link beside Add opportunity to the optional Chrome add-on's page, where it's explained,
 * downloaded and connected. Shown per extensionOfferShown; nothing is checked or asked here.
 */
export function ExtensionOffer() {
  const [kind, setKind] = useState<DeviceKind | null>(null);
  const { archived } = useArchivedTabs();
  const facts = useIntegrationFacts(kind === "computer");

  useEffect(() => setKind(deviceKind(navigator)), []);

  if (!extensionOfferShown({ kind, applicationsArchived: archived ? archived.has("applications") : null, extensionToken: facts.extensionToken })) return null;
  return (
    <Link href="/settings/extension?from=tracker" className="btn btn-sm btn-ghost">
      Save from Chrome
    </Link>
  );
}
