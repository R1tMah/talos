import type { KeyringSnapshot } from "./KeyringSnapshot";
import type { PrivateJournals } from "./PrivateJournals";

/**
 * The status the screens see. An account with it on is locked or unlocked on every device, PRF or
 * not (a device without PRF can still use the recovery key). Off, a device that can't give a PRF
 * result is unsupported, so the switch is hidden. `prf` undefined: still asking the browser.
 */
export function privateJournalsStatus(snap: KeyringSnapshot | null, prf: boolean | null | undefined, unsupported: boolean): PrivateJournals["status"] {
  if (!snap || snap.failed) return "loading";
  if (snap.record) return snap.keys ? "unlocked" : "locked";
  if (unsupported || prf === false) return "unsupported";
  return prf === undefined ? "loading" : "off";
}
