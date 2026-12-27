import { b64 } from "./b64";
import { gcm } from "./gcm";
import { hkdfKey } from "./hkdfKey";
import { KEY_INFO } from "./KEY_INFO";

/** The data key wrapped under another passkey's PRF output, for a second way in. */
export async function wrapForPasskey(raw: Uint8Array<ArrayBuffer>, prf: Uint8Array<ArrayBuffer>): Promise<string> {
  return b64.encode(await gcm.seal(await hkdfKey(prf, KEY_INFO.passkey), raw));
}
