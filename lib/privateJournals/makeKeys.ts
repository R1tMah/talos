import { b64 } from "./b64";
import { gcm } from "./gcm";
import { hkdfKey } from "./hkdfKey";
import { KEY_INFO } from "./KEY_INFO";
import type { KeyRecord } from "./KeyRecord";
import type { PrivateKeys } from "./PrivateKeys";
import { recoveryKey as recovery } from "./recoveryKey";

/**
 * A new account's keys, from the first passkey's PRF output: a random data key and P-256 key
 * pair, wrapped for the server under that passkey and a new recovery key. The raw data key and
 * private key exist only inside this call; the device keeps non-extractable copies.
 */
export async function makeKeys(passkey: { credentialId: string; prfSalt: Uint8Array<ArrayBuffer>; prf: Uint8Array<ArrayBuffer> }): Promise<{
  keys: PrivateKeys;
  recoveryKey: string;
  record: KeyRecord;
}> {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const dataKey = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  const pair = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const privateKey = await crypto.subtle.importKey("pkcs8", pkcs8, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
  const recoveryKey = recovery.make();
  const recoveryBytes = recovery.parse(recoveryKey)!;
  const record: KeyRecord = {
    publicKey: b64.encode(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))),
    wrappedPrivateKey: b64.encode(await gcm.seal(dataKey, pkcs8)),
    recoveryWrappedDataKey: b64.encode(await gcm.seal(await hkdfKey(recoveryBytes, KEY_INFO.recovery), raw)),
    wrappedRecoveryKey: b64.encode(await gcm.seal(dataKey, new TextEncoder().encode(recoveryKey))),
    encryptedAt: null,
    historyForgottenAt: null,
    passkeys: [{
      credentialId: passkey.credentialId,
      prfSalt: b64.encode(passkey.prfSalt),
      wrappedDataKey: b64.encode(await gcm.seal(await hkdfKey(passkey.prf, KEY_INFO.passkey), raw)),
    }],
  };
  raw.fill(0);
  pkcs8.fill(0);
  return { keys: { dataKey, privateKey }, recoveryKey, record };
}
