type PrfOutputs = { prf?: { enabled?: boolean; results?: { first?: BufferSource } } };

const bytes = (b: BufferSource): Uint8Array<ArrayBuffer> =>
  new Uint8Array(b instanceof ArrayBuffer ? b : (b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer));

/** The PRF output in a WebAuthn response, if the browser gave one. */
export const prfOutput = (cred: PublicKeyCredential): Uint8Array<ArrayBuffer> | null => {
  const first = (cred.getClientExtensionResults() as PrfOutputs).prf?.results?.first;
  return first ? bytes(first) : null;
};
