/** A passkey's answer: its credential id (base64url) and the PRF output for the salt it was asked. */
export interface PrfResult {
  credentialId: string;
  prf: Uint8Array<ArrayBuffer>;
}
