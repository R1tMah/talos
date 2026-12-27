/** The account's key rows as the device reads them: ciphertext, apart from the public key. */
export interface KeyRecord {
  /** P-256 public key, raw point, base64: what the server seals new entries to. */
  publicKey: string;
  /** The private key (PKCS#8) under the data key. */
  wrappedPrivateKey: string;
  /** The data key under the recovery key. */
  recoveryWrappedDataKey: string;
  /** The recovery key under the data key, so Settings can show it again. */
  wrappedRecoveryKey: string;
  /** When the text written before turning it on finished re-saving encrypted; null until then. */
  encryptedAt: string | null;
  /** When the readable copies the server kept (Undo history, deleted rows, the Chat log) were erased; null until then. */
  historyForgottenAt: string | null;
  passkeys: { credentialId: string; prfSalt: string; wrappedDataKey: string }[];
}
