import { encryptText } from "./encryptText";
import { privateKeyring } from "./privateKeyring";
import { PrivateLockedError } from "./PrivateLockedError";

/**
 * Journal or Season text as a device should save it: encrypted when the account has the mode on,
 * as given when it's off. Empty text stays empty. Throws PrivateLockedError when the mode is on
 * and this device is locked, empty text included: a locked screen holds "" in place of text it
 * couldn't open (renaming a season resends its plan), and saving that would erase it.
 */
export async function sealForDevice(text: string): Promise<string>;
export async function sealForDevice(text: string | null): Promise<string | null>;
export async function sealForDevice(text: string | null): Promise<string | null> {
  const s = await privateKeyring.get();
  if (!s.record) return text;
  if (!s.keys) throw new PrivateLockedError();
  return text ? encryptText(s.keys.dataKey, text) : text;
}
