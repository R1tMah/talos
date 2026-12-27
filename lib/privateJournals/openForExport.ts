import { privateOpener } from "./privateOpener";
import { PrivateLockedError } from "./PrivateLockedError";

/**
 * Stored journal or Season text opened for an export, in order. An export of private text needs
 * an unlocked device: rather than a file with gaps or encrypted text, it fails, asking to unlock.
 */
export async function openForExport<T extends string | null>(texts: readonly T[]): Promise<T[]> {
  const open = await privateOpener();
  const out = await Promise.all(texts.map(open));
  if (out.some((x) => x.locked)) throw new PrivateLockedError("Unlock your private journals to export them.");
  return out.map((x) => x.text as T);
}
