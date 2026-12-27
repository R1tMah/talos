"use client";

import { useContext } from "react";
import { PrivateJournalsContext } from "@/lib/privateJournals/PrivateJournalsContext";

/** Where private text would be on a device that hasn't unlocked: a quiet line and Unlock. */
export function LockedNotice() {
  const { unlock } = useContext(PrivateJournalsContext);
  return (
    <span className="locked-notice">
      <span className="muted">Locked: unlock to read</span>
      <button
        type="button"
        className="btn btn-sm"
        // Inside tappable rows: unlocking shouldn't also open the row.
        onClick={(event) => {
          event.stopPropagation();
          void unlock().catch(() => false);
        }}
      >
        Unlock
      </button>
    </span>
  );
}
