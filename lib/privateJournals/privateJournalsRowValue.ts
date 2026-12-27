import type { PrivateJournals } from "./PrivateJournals";

/** Settings' Private journals row value; undefined while the device is still being checked. */
export function privateJournalsRowValue(status: PrivateJournals["status"]): string | undefined {
  return {
    loading: undefined,
    unsupported: "Not on this device",
    off: "Off",
    locked: "Locked",
    unlocked: "On",
  }[status];
}
