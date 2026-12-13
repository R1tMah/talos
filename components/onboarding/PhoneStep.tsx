"use client";

import { useEffect, useState } from "react";
import { QrCode } from "@/components/QrCode";
import { phoneLink } from "@/lib/onboarding/phoneLink";

/**
 * The computer's last step: the Home Screen and notifications happen on the phone, so a QR
 * code opens Talos there. Settings > Setup checklist and the phone's own checklist card pick
 * it up from there. `onPhone` is for a phone that was misread as a computer: it switches this
 * visit to the phone's screens.
 */
export function PhoneStep({ onDone, onPhone }: { onDone: () => void; onPhone: () => void }) {
  const [link, setLink] = useState<string | null>(null);
  useEffect(() => setLink(phoneLink(location.origin)), []);
  // What this browser said about itself, shown once they say it's wrong, so a misread phone can be reported.
  const [seen, setSeen] = useState<string | null>(null);

  return (
    <section className="card ob-card">
      <h2>Now get Talos on your phone</h2>
      <p className="ob-note">Talos is built for your phone: add it to your Home Screen there, and turn on notifications. Scan this with your phone&rsquo;s camera:</p>
      <div className="ob-qr">{link && <QrCode text={link} label="QR code that opens Talos on your phone" />}</div>
      <p className="ob-note">Sign in with this same account. Your phone shows what&rsquo;s left to set up there.</p>
      <button type="button" className="btn btn-primary btn-block" onClick={onDone}>
        Done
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
