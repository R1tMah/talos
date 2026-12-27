"use client";

import { useContext, useState, type FormEvent } from "react";
import { AdvancedSettingsHeader } from "@/components/AdvancedSettingsHeader";
import { RecoveryKeyBox } from "@/components/RecoveryKeyBox";
import { PRIVATE_JOURNALS_COPY } from "@/lib/privateJournals/PRIVATE_JOURNALS_COPY";
import { PrivateJournalsContext } from "@/lib/privateJournals/PrivateJournalsContext";

/**
 * Settings > Private journals: turn it on (Face ID, then the recovery key), see the recovery key
 * again, add a passkey on another device, or unlock this device. There's no turning it off in
 * this trial.
 */
export default function PrivateJournalsSettingsPage() {
  const privateJournals = useContext(PrivateJournalsContext);
  const { status } = privateJournals;
  const [recoveryKey, setRecoveryKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");

  const run = async (work: () => Promise<string | null>) => {
    setBusy(true);
    setNote(null);
    setNote(await work().catch(() => "Something went wrong. Try again."));
    setBusy(false);
  };

  const turnOn = () => run(async () => {
    const result = await privateJournals.turnOn();
    if ("cancelled" in result) return "Nothing changed. You can turn it on whenever you like.";
    setRecoveryKey(result.recoveryKey);
    return null;
  });
  const showKey = () => run(async () => {
    setRecoveryKey(await privateJournals.showRecoveryKey());
    return null;
  });
  const addPasskey = () => run(async () => (await privateJournals.addPasskey() ? "Passkey added." : "No passkey was added."));
  const unlock = () => run(async () => (await privateJournals.unlock() ? null : "Didn’t unlock. Try again, or use your recovery key."));
  const unlockWithKey = (event: FormEvent) => {
    event.preventDefault();
    if (!typed.trim()) return;
    void run(async () => {
      if (!(await privateJournals.unlockWithRecoveryKey(typed.trim()))) return "That key didn’t unlock it. Check it and try again.";
      setTyped("");
      setTyping(false);
      return null;
    });
  };

  const noteLine = note && <p className="muted" role="status" style={{ margin: 0 }}>{note}</p>;

  return (
    <main className="screen">
      <AdvancedSettingsHeader title="Private journals" />

      {status === "unsupported" && (
        <div className="card pad">
          <p style={{ margin: 0 }}>This device can&rsquo;t keep your Seasons and journals private. Everything else works as usual.</p>
        </div>
      )}

      {status === "off" && (
        <div className="card pad" style={{ display: "grid", gap: "var(--s-3)" }}>
          <div>
            <p style={{ margin: 0 }}><strong>{PRIVATE_JOURNALS_COPY.headline}</strong></p>
            <p className="muted" style={{ margin: 0 }}>{PRIVATE_JOURNALS_COPY.line}</p>
          </div>
          <p className="muted" style={{ margin: 0 }}>
            Everything you&rsquo;ve already written in your Seasons and journals is made private too.
          </p>
          {busy ? (
            <p role="status" style={{ margin: 0, display: "flex", alignItems: "center", gap: "var(--s-2)" }}>
              <span className="spin-dot" aria-hidden /> Making your journals private&hellip;
            </p>
          ) : (
            <button type="button" className="btn btn-primary" onClick={turnOn}>Turn on</button>
          )}
          {noteLine}
        </div>
      )}

      {status === "unlocked" && (
        <>
          <div className="card list">
            <div className="row">
              <span className="row-label">Private journals</span>
              <span className="row-value">On</span>
            </div>
            {recoveryKey === null && (
              <button type="button" className="row" onClick={showKey} disabled={busy}>
                <span className="row-label">Show recovery key</span>
              </button>
            )}
            <button type="button" className="row" onClick={addPasskey} disabled={busy}>
              <span className="row-label">Add a passkey on another device</span>
            </button>
          </div>
          {noteLine}
          {recoveryKey !== null && <RecoveryKeyBox recoveryKey={recoveryKey} inSettings />}
          <div className="card pad">
            <p className="muted" style={{ margin: 0 }}>
              Only your passkeys and your recovery key can open your private Seasons and journals. If you lose all of
              them, no one can recover those entries, not even TALOS.
            </p>
          </div>
        </>
      )}

      {status === "locked" && (
        <div className="card pad" style={{ display: "grid", gap: "var(--s-3)" }}>
          <p style={{ margin: 0 }}>Your Seasons and journals are private. Unlock this device once to read and write them here.</p>
          <button type="button" className="btn btn-primary" onClick={unlock} disabled={busy}>Unlock with Face ID</button>
          {typing ? (
            <form onSubmit={unlockWithKey} style={{ display: "grid", gap: "var(--s-2)" }}>
              <label className="label" htmlFor="recovery-key-input">Recovery key</label>
              <textarea
                id="recovery-key-input" className="input" rows={3} value={typed} autoComplete="off" autoCapitalize="none"
                spellCheck={false} onChange={(event) => setTyped(event.target.value)} placeholder="Paste your recovery key"
              />
              <button type="submit" className="btn" disabled={busy || !typed.trim()}>Unlock</button>
            </form>
          ) : (
            <button type="button" className="btn" onClick={() => setTyping(true)}>Use recovery key</button>
          )}
          {noteLine}
        </div>
      )}
    </main>
  );
}
