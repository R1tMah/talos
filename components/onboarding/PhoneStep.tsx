"use client";

import { useEffect, useState } from "react";
import { QrCode } from "@/components/QrCode";
import { phoneLink } from "@/lib/onboarding/phoneLink";

/**
 * The computer's last step: the Home Screen and notifications happen on the phone, so a QR
 * code opens Talos there. Settings > Setup checklist and the phone's own checklist card pick
 * it up from there.
 */
export function PhoneStep({ onDone }: { onDone: () => void }) {
  const [link, setLink] = useState<string | null>(null);
  useEffect(() => setLink(phoneLink(location.origin)), []);

  return (
    <section className="card ob-card">
      <h2>Now get Talos on your phone</h2>
      <p className="ob-note">Talos is built for your phone: add it to your Home Screen there, and turn on notifications. Scan this with your phone&rsquo;s camera:</p>
      <div className="ob-qr">{link && <QrCode text={link} label="QR code that opens Talos on your phone" />}</div>
      <p className="ob-note">Sign in with this same account. Your phone shows what&rsquo;s left to set up there.</p>
      <button type="button" className="btn btn-primary btn-block" onClick={onDone}>
        Done
      </button>
    </section>
  );
}
