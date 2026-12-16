import { MONTHS_DEFAULT, type ChessData } from "./chess";
import { FRESH_MS } from "./chessFetch";

// Keep only the current account's requests in memory. A refresh invalidates
// other ranges too, since all ranges include the current month's games.
let account: string | undefined;
const ranges = new Map<number, { until: number; result: Promise<ChessData | null> }>();

export function loadChess(key: string | null | undefined, months: number, refresh = false) {
  if (!key) return Promise.resolve(null);
  if (account !== key || refresh) {
    ranges.clear();
    account = key;
  }
  const now = Date.now();
  for (const [range, entry] of ranges) {
    if (entry.until <= now) ranges.delete(range);
  }
  const hit = ranges.get(months);
  if (hit) return hit.result;

  const q = [months !== MONTHS_DEFAULT ? `months=${months}` : "", refresh ? "refresh" : ""].filter(Boolean).join("&");
  const result = fetch(`/api/chess${q ? `?${q}` : ""}`, { cache: "no-store" }).then(async res => {
    if (res.status === 403 && (await res.json().catch(() => null))?.off === "chess") return null;
    if (!res.ok) throw new Error(String(res.status));
    return await res.json() as ChessData;
  });
  const entry = { until: Infinity, result };
  ranges.set(months, entry);
  result.then(() => { entry.until = Date.now() + FRESH_MS; }, () => {
    if (ranges.get(months) === entry) ranges.delete(months);
  });
  return result;
}
