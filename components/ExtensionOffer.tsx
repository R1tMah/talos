"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { IconX } from "@/components/Icons";
import { useArchivedTabs } from "@/lib/archivedTabs";
import { connectNotice, connectWithSession } from "@/lib/extension/connectWithSession";
import { extensionOfferShown } from "@/lib/extension/extensionOfferShown";
import { pingExtension } from "@/lib/extension/pingExtension";
import { sendToExtension } from "@/lib/extension/sendToExtension";
import { FLAGS } from "@/lib/flags";
import { useIntegrationFacts } from "@/lib/integrations/useIntegrationFacts";
import { deviceKind } from "@/lib/onboarding/deviceKind";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import type { DeviceKind } from "@/lib/onboarding/types";

// A talos.* key, so signing out forgets it with the rest (clearUserStorage).
const DISMISSED = "talos.extensionOfferDismissed";

/**
 * One quiet line on the Applications screen, where the Chrome add-on helps: connect it in one
 * click when it's installed, else a link to its setup. Shown per extensionOfferShown; × hides it
 * on this browser for good, and the add-on stays in Settings > Integrations.
 */
export function ExtensionOffer() {
  const [kind, setKind] = useState<DeviceKind | null>(null);
  const [dismissed, setDismissed] = useState<boolean | null>(null);
  const [installed, setInstalled] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const { archived } = useArchivedTabs();
  const facts = useIntegrationFacts(kind === "computer");

  useEffect(() => {
    setKind(deviceKind(navigator));
    try {
      setDismissed(localStorage.getItem(DISMISSED) === "1");
    } catch {
      setDismissed(false);
    }
  }, []);

  const shown =
    !note?.ok &&
    extensionOfferShown({ kind, applicationsArchived: archived ? archived.has("applications") : null, extensionToken: facts.extensionToken, dismissed });

  useEffect(() => {
    if (shown && installed === undefined) pingExtension(sendToExtension).then(setInstalled, () => setInstalled(null));
  }, [shown, installed]);

  if (note?.ok) return <p role="status" className="faint" style={{ fontSize: "var(--t-sm)", margin: 0 }}>{note.text}</p>;
  if (!shown || installed === undefined) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISSED, "1");
    } catch {}
  };
  const connect = async () => {
    setBusy(true);
    setNote(null);
    const result = await connectWithSession(window.location.origin);
    if (result.status === "connected" && FLAGS.onboarding) await onboardingStore.tickChecklist(["extension"]).catch(() => {});
    if (result.status === "not_installed") setInstalled(null);
    setNote(connectNotice(result));
    setBusy(false);
  };

  return (
    <>
      <div className="card archived-bar" aria-label="Chrome add-on">
        <span className="muted">
          {installed ? "The TALOS add-on is in this Chrome. Connect it to save job postings here in one click." : "Save job postings here in one click with the TALOS add-on for Chrome."}
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: "var(--s-1)", flexShrink: 0 }}>
          {installed ? (
            <button type="button" className="btn btn-sm" disabled={busy} onClick={connect}>
              {busy ? "Connecting…" : "Connect"}
            </button>
          ) : (
            <Link href="/settings/extension?from=tracker" className="btn btn-sm">
              Set up
            </Link>
          )}
          <button type="button" className="icon-btn" aria-label="Not now" onClick={dismiss}>
            <IconX size={16} />
          </button>
        </span>
      </div>
      {note && (
        <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
          {note.text}
        </p>
      )}
    </>
  );
}
