"use client";

import Link from "next/link";
import { useContext, useState } from "react";
import { PrivateJournalsContext } from "@/lib/privateJournals/PrivateJournalsContext";

/**
 * Shown when an export needs private journal or Season text this device can't open. Unlock has
 * to be its own tap so the passkey prompt can open; `onUnlocked` reads the export again.
 */
export function UnlockToExport({ onUnlocked }: { onUnlocked: () => void }) {
  const { unlock } = useContext(PrivateJournalsContext);
  const [cancelled, setCancelled] = useState(false);
  const tap = async () => {
    setCancelled(false);
    if (await unlock().catch(() => false)) onUnlocked();
    else setCancelled(true);
  };
  return (
    <div className="card pad" role="alert" style={{ display: "grid", gap: "var(--s-3)" }}>
      <p style={{ margin: 0 }}>
        <strong>This device is locked.</strong> Your Seasons and journals are private, so they can only be exported
        once you unlock it. Nothing was copied or downloaded.
      </p>
      <button type="button" className="btn btn-primary" onClick={() => void tap()}>Unlock to export</button>
      {cancelled && <p className="faint" style={{ margin: 0, fontSize: "var(--t-xs)" }}>Still locked. Try again, or <Link href="/settings/private-journals">use your recovery key</Link>.</p>}
    </div>
  );
}
