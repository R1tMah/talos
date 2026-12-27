// Crockford base32: no I, L, O or U, so a key read aloud or retyped can't be misread.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/**
 * The recovery key: 20 random bytes (160 bits, enough that HKDF needs no stretching) as 32
 * base32 characters in groups of four, "7GQK-…". Shown once when the mode is turned on, and
 * again in Settings while unlocked.
 */
export const recoveryKey = {
  make(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(20));
    let bits = 0;
    let value = 0;
    let out = "";
    for (const b of bytes) {
      value = (value << 8) | b;
      bits += 8;
      while (bits >= 5) {
        out += ALPHABET[(value >>> (bits - 5)) & 31];
        bits -= 5;
      }
    }
    return out.match(/.{4}/g)!.join("-");
  },
  /** The key's bytes, from what the user pasted or typed (any case, dashes and spaces ignored); null when it isn't one. */
  parse(typed: string): Uint8Array<ArrayBuffer> | null {
    const chars = typed.toUpperCase().replace(/[\s-]/g, "").replace(/[IL]/g, "1").replace(/O/g, "0");
    if (chars.length !== 32) return null;
    const out = new Uint8Array(20);
    let bits = 0;
    let value = 0;
    let i = 0;
    for (const c of chars) {
      const v = ALPHABET.indexOf(c);
      if (v < 0) return null;
      value = ((value << 5) | v) & 0xffff;
      bits += 5;
      if (bits >= 8) {
        out[i++] = (value >>> (bits - 8)) & 255;
        bits -= 8;
      }
    }
    return out;
  },
};
