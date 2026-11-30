// The extension's two settings, kept in chrome.storage.local: the TALOS address and the token
// from TALOS Settings > Extension. Pure helpers here; the pages do the storage calls.

export const DEFAULT_BASE = "https://talos-ap6p.vercel.app";
export const TOKEN_RE = /^talos_ext_[0-9a-f]{64}$/;

/**
 * The TALOS address as an origin, or null. https for any host; plain http only for local
 * development (localhost or 127.0.0.1), so the token never crosses the network unencrypted.
 */
export function normalizeBase(input) {
  const raw = String(input ?? "").trim();
  if (!raw) return DEFAULT_BASE;
  let u;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.username || u.password) return null;
  if (u.protocol === "https:") return u.origin;
  if (u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1")) return u.origin;
  return null;
}

export const validToken = (t) => TOKEN_RE.test(String(t ?? "").trim());
