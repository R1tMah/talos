"use client";

import { useEffect, useState } from "react";
import { hourLabel } from "@/lib/onboarding/hourLabel";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import type { DeviceState } from "@/lib/push/deviceState";
import { readPushDevice } from "@/lib/readPushDevice";
import { subscribePush } from "@/lib/subscribePush";

/**
 * The last step: a nudge at a chosen hour on days nothing's been logged. Turning it on goes
 * through the same enable flow as Settings > Notifications. "Not now" always works.
 */
export function NotificationsStep({ onDone }: { onDone: () => void }) {
  const [hour, setHour] = useState(21);
  const [device, setDevice] = useState<DeviceState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    readPushDevice().then(
      (d) => setDevice(d.state),
      () => setDevice("unsupported"),
    );
  }, []);

  const finish = async (nudge: number | null) => {
    await onboardingStore.saveNudge(nudge);
    await onboardingStore.logEvent("notifications", { on: nudge !== null, hour: nudge });
    onDone();
  };

  // Straight from the tap: iOS only shows the permission prompt for a user gesture.
  const turnOn = async () => {
    setBusy(true);
    setError(null);
    try {
      if (device !== "on" && (await subscribePush()) === "denied") {
        setDevice((await readPushDevice()).state);
        setBusy(false);
        return setError("Notifications weren't allowed. You can turn them on later in Settings > Notifications.");
      }
      await finish(hour);
    } catch (e) {
      setBusy(false);
      setError(`Couldn't turn them on: ${(e as Error).message ?? e}`);
    }
  };

  const canEnable = device === "on" || device === "off";

  return (
    <section className="card ob-card">
      <h2>Want a nudge at {hourLabel(hour)} if you haven&rsquo;t logged?</h2>
      <p className="ob-note">One notification, only on days with nothing logged yet.</p>
      <label className="row" style={{ padding: 0 }}>
        <span className="row-label">Nudge at</span>
        <select className="row-select" value={hour} onChange={(e) => setHour(Number(e.target.value))}>
          {Array.from({ length: 24 }, (_, h) => (
            <option key={h} value={h}>
              {hourLabel(h)}
            </option>
          ))}
        </select>
      </label>
      {device === "install" && <p className="ob-note">Notifications on iPhone only work in Talos opened from the Home Screen.</p>}
      {device === "blocked" && <p className="ob-note">Notifications are blocked for Talos in this browser&rsquo;s settings.</p>}
      {device === "unsupported" && <p className="ob-note">This browser can&rsquo;t receive notifications.</p>}
      {error && <p className="ob-error" role="alert">{error}</p>}
      <div className="ob-actions">
        <button type="button" className="btn btn-primary btn-block" onClick={turnOn} disabled={busy || !canEnable}>
          {busy ? "Turning on…" : "Turn on"}
        </button>
        <button type="button" className="btn btn-ghost btn-block" onClick={() => finish(null).catch(() => setError("Couldn't save that. Try again."))} disabled={busy}>
          Not now
        </button>
      </div>
    </section>
  );
}
