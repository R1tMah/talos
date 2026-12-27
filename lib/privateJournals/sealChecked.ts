import { encryptText } from "./encryptText";
import { openText } from "./openText";
import type { PrivateKeys } from "./PrivateKeys";

/** Encrypted, after checking it opens back to exactly the same text, so a bad write can never lose words. */
export async function sealChecked(keys: PrivateKeys, text: string): Promise<string> {
  const env = await encryptText(keys.dataKey, text);
  if ((await openText(keys, env)) !== text) throw new Error("private journals: encryption didn't round-trip");
  return env;
}
