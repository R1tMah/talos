"use client";

import { useEffect, useState } from "react";
import { hourLabel } from "@/lib/onboarding/hourLabel";
import { notificationsView } from "@/lib/onboarding/notificationsView";
import { onboardingStore } from "@/lib/onboarding/onboardingStore";
import { unblockSteps } from "@/lib/onboarding/unblockSteps";
import type { DeviceState } from "@/lib/push/deviceState";
import { homeScreenSteps } from "@/lib/push/homeScreenSteps";
import { readPushDevice } from "@/lib/readPushDevice";
import { subscribePush } from "@/lib/subscribePush";

/**
 * Notifications on this device first, through the same enable flow as Settings >
 * Notifications; only once they're on, the nudge hour. Where they can't work yet it says how
 * to fix that and asks no hour. "Not now" always works. `initialDevice` skips the first read
 * (tests and previews); the real screen reads the device on mount.
 */
export function NotificationsStep({ onDone, initialDevice = null }: { onDone: () => void; initialDevice?: DeviceState | null }) {
  const [hour, setHour] = useState(21);
  const [device, setDevice] = useState<DeviceState | null>(initialDevice);
  const [steps, setSteps] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const read = () =>
    readPushDevice().then(
      (d) => setDevice(d.state),
      () => setDevice("unsupported"),
    );

  useEffect(() => {
    if (!initialDevice) read();
    setSteps(unblockSteps(navigator));
  }, [initialDevice]);

  const finish = async (nudge: number | null) => {
    setBusy(true);
    setError(null);
    try {
      await onboardingStore.saveNudge(nudge);
      await onboardingStore.logEvent("notifications", { on: device === "on", hour: nudge, device });
      onDone();
    } catch {
      setBusy(false);
      setError("Couldn't save that. Try again.");
    }
  };

  // Straight from the tap: iOS only shows the permission prompt for a user gesture.
  const allow = async () => {
    setBusy(true);
    setError(null);
    try {
      // A denial that blocks shows the unblock steps; a dismissed prompt can just be tried again.
      if ((await subscribePush()) === "denied") setError("Notifications weren't allowed.");
      await read();
    } catch (e) {
      setError(`Couldn't turn them on: ${(e as Error).message ?? e}`);
    }
    setBusy(false);
  };

  const view = notificationsView(device);
  const notNow = (label = "Not now") => (
    <button type="button" className="btn btn-ghost btn-block" onClick={() => finish(null)} disabled={busy}>
      {label}
    </button>
  );
  const errorLine = error && <p className="ob-error" role="alert">{error}</p>;

  if (view === "hour") {
    return (
      <section className="card ob-card">
        <h2>Notifications are on</h2>
        <p className="ob-note">Want a nudge at {hourLabel(hour)} on days you haven&rsquo;t logged anything by then? One notification, only on those days.</p>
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
        {errorLine}
        <div className="ob-actions">
          <button type="button" className="btn btn-primary btn-block" onClick={() => finish(hour)} disabled={busy}>
            {busy ? "Saving…" : `Nudge me at ${hourLabel(hour)}`}
          </button>
          {notNow("No nudge")}
        </div>
      </section>
    );
  }

  if (view === "install") {
    return (
      <section className="card ob-card">
        <h2>Notifications need the Home Screen app</h2>
        <p className="ob-note">On iPhone, notifications only work in Talos opened from the Home Screen. Add Talos to your Home Screen:</p>
        <ol className="ob-app-steps">
          {homeScreenSteps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <p className="ob-note">Then turn them on there, in Settings → Setup checklist.</p>
        {errorLine}
        <div className="ob-actions">{notNow("Finish setup now, do this later")}</div>
      </section>
    );
  }

  if (view === "blocked") {
    return (
      <section className="card ob-card">
        <h2>Notifications are blocked</h2>
        <p className="ob-note">Talos was blocked from sending notifications on this device. To allow them:</p>
        <ol className="ob-app-steps">
          {steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        {errorLine}
        <div className="ob-actions">
          <button type="button" className="btn btn-block" onClick={read} disabled={busy}>
            Check again
          </button>
          {notNow()}
        </div>
      </section>
    );
  }

  if (view === "unsupported") {
    return (
      <section className="card ob-card">
        <h2>No notifications in this browser</h2>
        <p className="ob-note">This browser can&rsquo;t receive notifications. Open Talos in Chrome or Safari to turn them on later.</p>
        {errorLine}
        <div className="ob-actions">{notNow("Continue")}</div>
      </section>
    );
  }

  return (
    <section className="card ob-card">
      <h2>Turn on notifications</h2>
      <p className="ob-note">Talos can send you one nudge on days you haven&rsquo;t logged anything. You pick the hour next, then log your first entry.</p>
      {errorLine}
      <div className="ob-actions">
        <button type="button" className="btn btn-primary btn-block" onClick={allow} disabled={busy || view === "loading"}>
          {busy ? "Asking…" : "Allow notifications"}
        </button>
        {notNow()}
      </div>
    </section>
  );
}
