"use client";

import { useContext, type ReactNode } from "react";
import { PrivateJournalsContext } from "@/lib/privateJournals/PrivateJournalsContext";

/** A form that writes private text, or, on a device that hasn't unlocked, a card asking to unlock first. */
export function UnlockToWrite({ what, children }: { what: string; children: ReactNode }) {
  const { status, unlock } = useContext(PrivateJournalsContext);
  if (status !== "locked") return children;
  return (
    <div className="card pad" style={{ display: "grid", gap: "var(--s-3)" }}>
      <p style={{ margin: 0 }}>Your Seasons and journals are private. Unlock this device to write {what}.</p>
      <button type="button" className="btn btn-primary" onClick={() => void unlock().catch(() => false)}>Unlock</button>
    </div>
  );
}
