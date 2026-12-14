"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { IconCheck } from "@/components/Icons";
import { QrCode } from "@/components/QrCode";
import { useAiOff } from "@/lib/ai/useAiOff";
import { connectNotice, connectWithSession } from "@/lib/extension/connectWithSession";
import { pingExtension } from "@/lib/extension/pingExtension";
import { sendToExtension } from "@/lib/extension/sendToExtension";
import { checklistDone } from "@/lib/onboarding/checklistDone";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { phoneLink } from "@/lib/onboarding/phoneLink";
import type { OnboardingState } from "@/lib/onboarding/types";
import { useChecklistFacts } from "@/lib/onboarding/useChecklistFacts";
import { ConnectorSteps } from "./ConnectorSteps";

/**
 * The computer's setup wrap-up before the final first-log step: celebrates being set up, lets a
 * laptop-first user connect MCP and the Chrome extension right here, shows the optional phone QR
 * code, and ends on a big "Log your first item" CTA. `onPhone` switches a misread phone to
 * phone setup.
 */
export function PhoneStep({ state, onDone, onPhone, onRefresh }: {
  state?: Pick<OnboardingState, "checklistDone" | "firstLogAt">;
  onDone: () => void;
  onPhone: () => void;
  onRefresh?: () => void;
}) {
  const aiOff = useAiOff() === true;
  const facts = useChecklistFacts("computer", state?.checklistDone ?? [], true, onRefresh);
  const [link, setLink] = useState<string | null>(null);
  const [showMcp, setShowMcp] = useState(false);
  const [installed, setInstalled] = useState<string | null | undefined>(undefined);
  const [extBusy, setExtBusy] = useState(false);
  const [extNote, setExtNote] = useState<{ text: string; ok: boolean } | null>(null);
  // What this browser said about itself, shown once they say it's wrong, so a misread phone can be reported.
  const [seen, setSeen] = useState<string | null>(null);

  useEffect(() => {
    setLink(phoneLink(location.origin));
    pingExtension(sendToExtension).then(setInstalled, () => setInstalled(null));
  }, []);

  const connectorDone = !!facts && checklistDone("connector", facts);
  const extensionDone = !!facts && checklistDone("extension", facts);

  const connectExt = async () => {
    setExtBusy(true);
    setExtNote(null);
    const result = await connectWithSession(window.location.origin);
    setExtNote(connectNotice(result));
    if (result.status === "connected") {
      await onboardingStore.tickChecklist(["extension"]).then(() => onRefresh?.(), () => {});
    }
    if (result.status === "not_installed") setInstalled(null);
    setExtBusy(false);
  };

  return (
    <section className="card ob-card">
      <h1 className="ob-all-set">You&rsquo;re all set!</h1>
      <p className="ob-note">If you want, set up your laptop tools right here or any time in Settings:</p>

      {!aiOff && (
        <div className="ob-setup-block">
          <div className="ob-setup-head">
            <span className="ob-setup-title">
              <span className="ob-tick" data-done={connectorDone ? "" : undefined} aria-label={connectorDone ? "Connected" : "Optional"}>
                {connectorDone && <IconCheck />}
              </span>
              <b>Claude or Gemini (MCP)</b>
            </span>
            {connectorDone ? (
              <span className="ob-note">Connected</span>
            ) : (
              <button type="button" className="btn btn-sm" onClick={() => setShowMcp((v) => !v)}>
                {showMcp ? "Hide" : "Set up"}
              </button>
            )}
          </div>
          {!connectorDone && !showMcp && (
            <p className="ob-note">Log food from photos, read totals, or talk through workouts in Claude or Gemini.</p>
          )}
          {showMcp && !connectorDone && <ConnectorSteps />}
        </div>
      )}

      <div className="ob-setup-block">
        <div className="ob-setup-head">
          <span className="ob-setup-title">
            <span className="ob-tick" data-done={extensionDone ? "" : undefined} aria-label={extensionDone ? "Connected" : "Optional"}>
              {extensionDone && <IconCheck />}
            </span>
            <b>Chrome extension</b>
          </span>
          {extensionDone ? (
            <span className="ob-note">Connected</span>
          ) : (
            <button type="button" className="btn btn-sm" onClick={connectExt} disabled={extBusy}>
              {extBusy ? "Connecting…" : "Connect extension"}
            </button>
          )}
        </div>
        {!extensionDone && (
          <p className="ob-note">
            {installed ? `Extension v${installed} detected in Chrome—connect in one click.` : "Capture job postings and Overleaf resumes in Chrome."}
            {" "}
            <Link href="/settings/extension" className="ob-link">
              Extension settings
            </Link>
          </p>
        )}
        {extNote && (
          <p className={extNote.ok ? "ob-note" : "ob-error"} role={extNote.ok ? "status" : "alert"}>
            {extNote.text}
          </p>
        )}
      </div>

      <h2>Also on your phone (optional)</h2>
      <p className="ob-note">Talos is built for your phone: scan this to add it to your Home Screen and turn on notifications.</p>
      <div className="ob-qr">{link && <QrCode text={link} label="QR code that opens Talos on your phone" />}</div>

      <button type="button" className="btn btn-primary btn-block ob-start" onClick={onDone}>
        {state?.firstLogAt ? "Start using Talos" : "Log your first item"}
      </button>

      <div className="ob-actions">
        {seen ? (
          <button type="button" className="ob-link" onClick={onPhone}>
            Switch to phone setup
          </button>
        ) : (
          <button type="button" className="ob-link" onClick={() => setSeen(`${navigator.userAgent} · ${navigator.platform} · touch ${navigator.maxTouchPoints}`)}>
            I&rsquo;m on my phone
          </button>
        )}
      </div>
      {seen && <p className="ob-note">This browser says: {seen}</p>}
    </section>
  );
}
