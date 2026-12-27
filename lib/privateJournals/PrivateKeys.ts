/** What an unlocked device holds: both non-extractable, kept in IndexedDB until sign out. */
export interface PrivateKeys {
  /** AES-256-GCM: what the device encrypts and decrypts with. */
  dataKey: CryptoKey;
  /** P-256 ECDH: opens what the server sealed to the public key. */
  privateKey: CryptoKey;
}
