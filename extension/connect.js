// TALOS's "Connect extension" button. A TALOS page sends { type: "ping" } to see whether the
// extension is installed, then { type: "connect", token, base } with a token it just created.
// Chrome delivers external messages only from the manifest's externally_connectable pages, and
// the sender's origin is checked again here: a message's own claims are never trusted.

import { ALLOWED_BASES, normalizeBase, validToken } from "./settings.js";

/**
 * The reply to one external message. `storage` is chrome.storage.local (or a stand-in), and
 * nothing is written unless the reply is ok.
 */
export async function handleExternal(message, sender, storage, version) {
  const origin = sender?.origin;
  if (typeof origin !== "string" || !ALLOWED_BASES.includes(origin)) return { ok: false, error: "origin" };
  if (message?.type === "ping") return { ok: true, version };
  if (message?.type !== "connect") return { ok: false, error: "type" };
  const token = String(message.token ?? "").trim();
  if (!validToken(token)) return { ok: false, error: "token" };
  // The page connects the extension to itself: production can't point it at localhost, or the reverse.
  if (!message.base || normalizeBase(message.base) !== origin) return { ok: false, error: "base" };
  await storage.set({ base: origin, token });
  return { ok: true, version };
}
