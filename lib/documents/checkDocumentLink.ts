// No "use client": pure, so it's unit tested.

import { normalizeLink } from "../jobAttachments";

/**
 * A link version as typed or pasted, ready to save: "https://" added to a bare host, http(s)
 * only, no spaces, at most 2,048 characters (the migration's limit).
 */
export function checkDocumentLink(text: string): { ok: true; url: string } | { ok: false; reason: string } {
  if (!text.trim()) return { ok: false, reason: "Paste a link." };
  const url = normalizeLink(text);
  if (!url) return { ok: false, reason: "That isn't a web link." };
  if (url.length > 2048) return { ok: false, reason: "The link is over 2,048 characters." };
  return { ok: true, url };
}
