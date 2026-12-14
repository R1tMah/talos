"use client";

import { useEffect, useId, useState } from "react";
import { hourLabel } from "@/lib/onboarding/hourLabel";
import { notificationsView } from "@/lib/onboarding/notificationsView";
import { useOnboardingActions } from "@/lib/onboarding/useOnboardingActions";
import { unblockSteps } from "@/lib/onboarding/unblockSteps";
import type { DeviceState } from "@/lib/push/deviceState";
import { homeScreenSteps } from "@/lib/push/homeScreenSteps";

/**
 * Notifications on this device: asks "Notifications on?" via radio buttons and, when Yes is
 * picked, lets them choose the nudge hour; permission is requested on Continue when push isn't
 * on yet. Where push can't work yet it says how to fix that and asks no hour.
 */
export function NotificationsStep({
  onDone,
  initialDevice = null,
  initialChoice,
}: {
  onDone: () => void;
  initialDevice?: DeviceState | null;
  initialChoice?: "yes" | "no" | null;
}) {
  const { store, enablePush, readPushDevice } = useOnboardingActions();
  const radioLabelId = useId();
  const [hour, setHour] = useState(21);
  const [device, setDevice] = useState<DeviceState | null>(initialDevice);
  const [choice, setChoice] = useState<"yes" | "no" | null>(() => initialChoice ?? (initialDevice === "on" ? "yes" : null));
  const [steps, setSteps] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const read = () =>
    readPushDevice().then(
      (next) => {
        setDevice(next);
        if (next === "on") setChoice((c) => c ?? "yes");
        return next;
      },
      () => {
        setDevice("unsupported");
        return "unsupported" as const;
      },
    );

  useEffect(() => {
    if (!initialDevice) read();
    setSteps(unblockSteps(navigator));
  }, [initialDevice]);

  const finish = async (nudge: number | null, currentDevice: DeviceState | null) => {
    setBusy(true);
    setError(null);
    try {
      await store.saveNudge(nudge);
      await store.logEvent("notifications", { on: currentDevice === "on", hour: nudge, device: currentDevice });
      onDone();
    } catch {
      setBusy(false);
      setError("Couldn't save that. Try again.");
    }
  };

  // Straight from the tap: iOS only shows the permission prompt for a user gesture.
  const submit = async () => {
    if (choice === null) return;
    if (choice === "no") return finish(null, device);
    setBusy(true);
    setError(null);
    let current = device;
    if (current !== "on") {
      try {
        const res = await enablePush();
        current = await read();
        if (res === "denied") {
          setBusy(false);
          setError("Notifications weren't allowed.");
          return;
        }
      } catch (e) {
        setBusy(false);
        setError(`Couldn't turn them on: ${(e as Error).message ?? e}`);
        return;
      }
    }
    await finish(hour, current);
  };

  const view = notificationsView(device);
  const notNow = (label = "Not now") => (
    <button type="button" className="btn btn-ghost btn-block" onClick={() => finish(null, device)} disabled={busy}>
      {label}
    </button>
  );
  const errorLine = error && <p className="ob-error" role="alert">{error}</p>;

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
      <h2>Notifications</h2>
      <p className="ob-note">Talos can send you one nudge on days you haven&rsquo;t logged anything by your chosen time.</p>
      <div className="ob-field" role="radiogroup" aria-labelledby={radioLabelId}>
        <span id={radioLabelId} className="label">Notifications on?</span>
        <div className="list ob-tabs">
          <label className="row ob-radio">
            <input
              type="radio"
              name="notifications-on"
              value="yes"
              checked={choice === "yes"}
              onChange={() => setChoice("yes")}
              disabled={busy}
            />
            <span className="row-label">Yes</span>
          </label>
          <label className="row ob-radio">
            <input
              type="radio"
              name="notifications-on"
              value="no"
              checked={choice === "no"}
              onChange={() => setChoice("no")}
              disabled={busy}
            />
            <span className="row-label">No</span>
          </label>
        </div>
      </div>
      {choice === "yes" && (
        <div className="list ob-tabs">
          <label className="row">
            <span className="row-label">Nudge at</span>
            <select className="row-select" value={hour} onChange={(e) => setHour(Number(e.target.value))} disabled={busy}>
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {hourLabel(h)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {errorLine}
      <div className="ob-actions">
        <button
          type="button"
          className="btn btn-primary btn-block"
          onClick={submit}
          disabled={busy || view === "loading" || choice === null}
        >
          {busy ? (choice === "yes" && device !== "on" ? "Asking…" : "Saving…") : "Continue"}
        </button>
      </div>
    </section>
  );
}
