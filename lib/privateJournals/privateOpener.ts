import { isEnvelope } from "./isEnvelope";
import { openText } from "./openText";
import { privateKeyring } from "./privateKeyring";

/**
 * Opens stored journal or Season text for a screen: plain text comes back as it is, an envelope
 * decrypted, or `locked` (with empty text, never the envelope) when this device can't open it.
 * One keyring read per batch of rows.
 */
export async function privateOpener(): Promise<(stored: string | null) => Promise<{ text: string | null; locked: boolean }>> {
  const { keys } = await privateKeyring.get();
  return async (stored) => {
    if (!isEnvelope(stored)) return { text: stored, locked: false };
    if (!keys) return { text: "", locked: true };
    try {
      return { text: await openText(keys, stored), locked: false };
    } catch {
      return { text: "", locked: true };
    }
  };
}
