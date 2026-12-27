import type { KeyRecord } from "./KeyRecord";
import type { PrivateKeys } from "./PrivateKeys";

/** What this device knows about the signed-in account's private journals. */
export interface KeyringSnapshot {
  userId: string | null;
  /** The account's key rows; null with the mode off, or when they couldn't be read (`failed`). */
  record: KeyRecord | null;
  /** This device's keys; null until it unlocks. */
  keys: PrivateKeys | null;
  /**
   * The key rows couldn't be read. Writes go on as if the mode were off: for an account that
   * has it on, the database guard refuses readable text, so nothing is stored readable.
   */
  failed: boolean;
}
