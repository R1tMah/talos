import { PrivateLockedError } from "./PrivateLockedError";

/** For an export built from rows a reader already opened: fails, asking to unlock, when any couldn't be. */
export function assertUnlocked(locked: boolean): void {
  if (locked) throw new PrivateLockedError("Unlock your private journals to export them.");
}
