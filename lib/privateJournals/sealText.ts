import { b64 } from "./b64";
import { ENVELOPE_PREFIX } from "./ENVELOPE_PREFIX";
import { gcm } from "./gcm";
import { hkdfKey } from "./hkdfKey";

const CURVE = { name: "ECDH", namedCurve: "P-256" } as const;

/**
 * Text sealed to the user's public key (ECIES: an ephemeral P-256 key, ECDH, HKDF, AES-GCM), as
 * the server saves what reaches it before any device has it. Only the private key, which exists
 * in the clear only on the user's devices, opens it. `publicKey` is the raw point, base64.
 */
export async function sealText(publicKey: string, text: string): Promise<string> {
  const them = await crypto.subtle.importKey("raw", b64.decode(publicKey), CURVE, false, []);
  const eph = (await crypto.subtle.generateKey(CURVE, false, ["deriveBits"])) as CryptoKeyPair;
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: them }, eph.privateKey, 256));
  const ephRaw = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const key = await hkdfKey(shared, "talos-private sealed v1", ephRaw);
  const ct = await gcm.seal(key, new TextEncoder().encode(text));
  const out = new Uint8Array(ephRaw.length + ct.length);
  out.set(ephRaw);
  out.set(ct, ephRaw.length);
  return `${ENVELOPE_PREFIX}sealed:${b64.encode(out)}`;
}
