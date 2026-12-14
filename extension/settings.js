// The extension's two settings, kept in chrome.storage.local: which TALOS to send to and the
// token from TALOS Settings > Extension. Pure helpers here; the pages do the storage calls.

export const DEFAULT_BASE = "https://t4l0s.vercel.app";
/**
 * The only places the token and job text may go: production, staging, and a local dev server.
 * Same as the manifest's host permissions. talos-ap6p is production's old address: installs
 * that saved it keep working.
 */
export const ALLOWED_BASES = [DEFAULT_BASE, "https://talos-ap6p.vercel.app", "https://talos-staging.vercel.app", "http://localhost:3000"];
export const TOKEN_RE = /^talos_ext_[0-9a-f]{64}$/;

/** The chosen TALOS as an origin from ALLOWED_BASES, or null for anything else. Blank means production. */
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
  return ALLOWED_BASES.includes(u.origin) ? u.origin : null;
}

export const validToken = (t) => TOKEN_RE.test(String(t ?? "").trim());
