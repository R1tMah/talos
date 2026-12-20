"use client";

import { useEffect, useState } from "react";
import { QrCode } from "@/components/QrCode";
import { phoneLink } from "@/lib/onboarding/phoneLink";
import { LaterInSettings } from "./LaterInSettings";

/**
 * A computer's last screen: setup is finished, the phone QR code is there for using Talos on
 * the phone too, and it ends on "Go to Home". `onPhone` switches a misread phone to phone
 * setup.
 */
export function PhoneStep({ onDone, onPhone }: { onDone: () => void; onPhone: () => void }) {
  const [link, setLink] = useState<string | null>(null);
  // What this browser said about itself, shown once they say it's wrong, so a misread phone can be reported.
  const [seen, setSeen] = useState<string | null>(null);

  useEffect(() => setLink(phoneLink(location.origin)), []);

  return (
    <section className="card ob-card">
      <h1 className="ob-all-set">You&rsquo;re all set!</h1>

      <h2>Also on your phone (optional)</h2>
      <p className="ob-note">Talos is built for your phone: scan this to add it to your Home Screen and turn on notifications.</p>
      <div className="ob-qr">{link && <QrCode text={link} label="QR code that opens Talos on your phone" />}</div>

      <button type="button" className="btn btn-primary btn-block ob-start" onClick={onDone}>
        Go to Home
      </button>
      <LaterInSettings />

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
