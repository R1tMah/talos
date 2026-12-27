/** A dollar amount typed in a prompt: blank is no cap, null is not a usable number. */
export function parseCap(text: string): number | null | "none" {
  const t = text.trim().replace(/^\$/, "");
  if (!t) return "none";
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}
