/**
 * A fixed-window counter per key: true while the key has had fewer than `limit` hits in the
 * current window. In memory, so per server instance: it stops one crash loop in one tab from
 * flooding /api/errors, and log_app_error's hourly caps bound the table across instances.
 * Keys whose window has passed are dropped once the map holds `maxKeys`, so it can't grow forever.
 */
export function rateLimiter({ limit, windowMs, maxKeys = 10_000 }: { limit: number; windowMs: number; maxKeys?: number }) {
  const hits = new Map<string, { start: number; n: number }>();
  return (key: string, now = Date.now()): boolean => {
    let h = hits.get(key);
    if (!h || now - h.start >= windowMs) {
      if (!h && hits.size >= maxKeys) {
        for (const [k, v] of hits) if (now - v.start >= windowMs) hits.delete(k);
        if (hits.size >= maxKeys) return false;
      }
      h = { start: now, n: 0 };
      hits.set(key, h);
    }
    if (h.n >= limit) return false;
    h.n++;
    return true;
  };
}
