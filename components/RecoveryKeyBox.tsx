"use client";

import { useState } from "react";
import { saveRecoveryKey } from "@/lib/privateJournals/saveRecoveryKey";

/**
 * The recovery key after turning private journals on, or from Settings: the key, Copy and Save.
 * Nothing asks them to type it back; Settings can show it again while this device is unlocked.
 */
export function RecoveryKeyBox({ recoveryKey, inSettings = false }: { recoveryKey: string; inSettings?: boolean }) {
  const [done, setDone] = useState<"copied" | "saved" | "failed" | null>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(recoveryKey);
      setDone("copied");
    } catch {
      setDone("failed");
    }
  };
  const save = async () => {
    const outcome = await saveRecoveryKey(recoveryKey);
    if (outcome !== "cancelled") setDone(outcome === "failed" ? "failed" : "saved");
  };

  return (
    <section className="card pad recovery-key" aria-label="Recovery key">
      <h2 className="label">Recovery key</h2>
      <p className="muted">
        If you lose every device with your passkey, this key is the only way to read your private Seasons and journals.
        Keep it somewhere safe, outside TALOS.
      </p>
      <code className="recovery-key-value">{recoveryKey}</code>
      <div className="recovery-key-actions">
        <button type="button" className="btn" onClick={copy}>Copy</button>
        <button type="button" className="btn" onClick={save}>Save</button>
      </div>
      <p className="muted" role="status">
        {done === "copied" ? "Copied." : done === "saved" ? "Saved." : done === "failed" ? "Couldn’t do that. Try the other button, or write it down." : null}
      </p>
      {!inSettings && <p className="muted">You can see it again in Settings &gt; Private journals.</p>}
    </section>
  );
}
