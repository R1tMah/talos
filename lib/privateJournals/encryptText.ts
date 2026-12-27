import { b64 } from "./b64";
import { ENVELOPE_PREFIX } from "./ENVELOPE_PREFIX";
import { gcm } from "./gcm";

/** Text under the user's data key, as a device saves it. */
export async function encryptText(dataKey: CryptoKey, text: string): Promise<string> {
  return `${ENVELOPE_PREFIX}sym:${b64.encode(await gcm.seal(dataKey, new TextEncoder().encode(text)))}`;
}
