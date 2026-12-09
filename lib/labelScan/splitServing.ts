// A saved food has a serving amount and a unit ("per 2/3 cup" is 0.67 and "cup (55g)").
// A label prints one string, so the leading number, whole, decimal or fraction, is split off.
const LEADING = /^\s*(?:(\d+)\s+(\d+)\/(\d+)|(\d+)\/(\d+)|(\d+(?:\.\d+)?))\s*(.*)$/;

export function splitServing(text: string): { amount: number; unit: string } {
  const m = text.match(LEADING);
  if (!m) return { amount: 1, unit: text.trim() || "serving" };
  const n = m[1] ? Number(m[1]) + Number(m[2]) / Number(m[3]) : m[4] ? Number(m[4]) / Number(m[5]) : Number(m[6]);
  if (!Number.isFinite(n) || n <= 0) return { amount: 1, unit: text.trim() || "serving" };
  return { amount: Math.round(n * 100) / 100, unit: m[7].trim() || "serving" };
}
