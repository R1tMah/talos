import { b64 } from "./b64";
import { gcm } from "./gcm";
import type { KeyRecord } from "./KeyRecord";
import type { PrivateKeys } from "./PrivateKeys";

/** The recovery key again, from its copy under the data key: Settings shows it while unlocked. */
export async function readRecoveryKey(record: KeyRecord, keys: PrivateKeys): Promise<string> {
  return new TextDecoder().decode(await gcm.open(keys.dataKey, b64.decode(record.wrappedRecoveryKey)));
}
