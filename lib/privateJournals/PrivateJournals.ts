/**
 * Private journals (end-to-end encryption of journal entries and Season text) as the screens
 * see it. "unsupported": this device can't make a passkey with the PRF extension, so the
 * switch is hidden. "locked": the account has it on but this device hasn't unlocked yet.
 */
export type PrivateJournals = {
  status: "loading" | "unsupported" | "off" | "locked" | "unlocked";
  /** Creates the passkey (Face ID) and the keys, then returns the recovery key to show. */
  turnOn(): Promise<{ recoveryKey: string } | { cancelled: true }>;
  /** Face ID with an existing passkey. False when cancelled or it didn't match. */
  unlock(): Promise<boolean>;
  unlockWithRecoveryKey(recoveryKey: string): Promise<boolean>;
  /** Only while unlocked. */
  showRecoveryKey(): Promise<string>;
  /** Adds another passkey (another device) as a second way in. Only while unlocked. */
  addPasskey(): Promise<boolean>;
};
