import { MONTHS_DEFAULT, type ChessData } from "./chess";

const HOME_MS = 15 * 60_000;

// Keep only the current account's requests in memory. A refresh invalidates
// other ranges too, since all ranges include the current month's games.
let account: string | undefined;
const ranges = new Map<number, { loadedAt: number; result: Promise<ChessData | null> }>();

export function loadChess(key: string | null | undefined, months: number, mode: "home" | "chess" | "refresh" | "push" = "chess") {
  if (!key) return Promise.resolve(null);
  const refresh = mode === "refresh" || mode === "push";
  if (account !== key || refresh) {
    ranges.clear();
    account = key;
  }
  const now = Date.now();
  for (const [range, entry] of ranges) {
    if (now - entry.loadedAt >= HOME_MS) ranges.delete(range);
  }
  const hit = ranges.get(months);
  // The reader sets the deadline, even if the other screen initiated the fetch.
  if (hit && (mode === "home" || now - hit.loadedAt < 5 * 60_000)) return hit.result;

  const q = [months !== MONTHS_DEFAULT ? `months=${months}` : "", refresh ? "refresh" : ""].filter(Boolean).join("&");
  const result = fetch(`/api/chess${q ? `?${q}` : ""}`, { cache: "no-store" }).then(async res => {
    if (res.status === 403 && (await res.json().catch(() => null))?.off === "chess") return null;
    if (!res.ok) throw new Error(String(res.status));
    return await res.json() as ChessData;
  });
  const entry = { loadedAt: Infinity, result };
  ranges.set(months, entry);
  result.then(() => { entry.loadedAt = Date.now(); }, () => {
    if (ranges.get(months) === entry) ranges.delete(months);
  });
  return result;
}
