import { b64 } from "./b64";
import { gcm } from "./gcm";
import { hkdfKey } from "./hkdfKey";
import { KEY_INFO } from "./KEY_INFO";
import type { KeyRecord } from "./KeyRecord";
import type { PrivateKeys } from "./PrivateKeys";
import { recoveryKey } from "./recoveryKey";

type Way = { passkey: { prf: Uint8Array<ArrayBuffer>; wrappedDataKey: string } } | { recoveryKey: string };

/** The raw data key, from a passkey's PRF output or the recovery key. Throws when it doesn't open. */
async function rawDataKey(record: KeyRecord, way: Way): Promise<Uint8Array<ArrayBuffer>> {
  if ("passkey" in way) return gcm.open(await hkdfKey(way.passkey.prf, KEY_INFO.passkey), b64.decode(way.passkey.wrappedDataKey));
  const bytes = recoveryKey.parse(way.recoveryKey);
  if (!bytes) throw new Error("not a recovery key");
  return gcm.open(await hkdfKey(bytes, KEY_INFO.recovery), b64.decode(record.recoveryWrappedDataKey));
}

/**
 * The device's keys from one way in. Null when it doesn't open (a wrong recovery key, another
 * account's passkey). `raw` is the data key's bytes for a caller that must wrap it again (adding
 * a passkey); everyone else drops it.
 */
export async function unwrapKeys(record: KeyRecord, way: Way): Promise<(PrivateKeys & { raw: Uint8Array<ArrayBuffer> }) | null> {
  try {
    const raw = await rawDataKey(record, way);
    const dataKey = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
    const pkcs8 = await gcm.open(dataKey, b64.decode(record.wrappedPrivateKey));
    const privateKey = await crypto.subtle.importKey("pkcs8", pkcs8, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
    pkcs8.fill(0);
    return { dataKey, privateKey, raw };
  } catch {
    return null;
  }
}
