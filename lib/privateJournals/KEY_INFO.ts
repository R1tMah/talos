/** HKDF labels, so a PRF output and a recovery key never derive the same wrapping key. */
export const KEY_INFO = { passkey: "talos-private passkey v1", recovery: "talos-private recovery v1" } as const;
