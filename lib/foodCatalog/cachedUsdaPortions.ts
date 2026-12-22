import { unstable_cache } from "next/cache";
import type { CatalogPortion } from "./CatalogFood";
import { fetchUsdaPortions } from "./fetchUsdaPortions";

type Portions = CatalogPortion[] | null;

// One definition, so every call shares the same key (the callback's source, "usda-portions" and
// the id): only `load` differs, and it is what fills a miss. Portions don't change, so 30 days.
const portionsCache = (load: (id: number) => Promise<Portions>) =>
  unstable_cache((id: number) => load(id), ["usda-portions"], { revalidate: 30 * 86400 });

/**
 * Each USDA food's household portions (`fetchUsdaPortions`), from Next's data cache where it has
 * them and otherwise from one bulk request for all the misses. A food whose portions couldn't be
 * fetched is left out, and isn't cached.
 */
export async function cachedUsdaPortions(ids: number[]): Promise<Map<number, Portions>> {
  const unique = [...new Set(ids)];
  // A miss can only be told from a hit once the cache calls `load` or answers, so the bulk
  // request goes out when every id has done one or the other.
  const undecided = new Set(unique);
  const misses = new Map<number, PromiseWithResolvers<Portions>>();
  let sent = false;
  const send = () => {
    if (sent || undecided.size || !misses.size) return;
    sent = true;
    const batch = [...misses];
    fetchUsdaPortions(batch.map(([id]) => id)).then(
      (found) => batch.forEach(([id, miss]) => found.has(id) ? miss.resolve(found.get(id)!) : miss.reject(new Error("USDA didn't return this food."))),
      (error) => batch.forEach(([, miss]) => miss.reject(error)),
    );
  };
  const load = async (id: number) => {
    // A stale entry's background refresh can ask after the batch has gone.
    if (sent) {
      const found = await fetchUsdaPortions([id]);
      if (!found.has(id)) throw new Error("USDA didn't return this food.");
      return found.get(id)!;
    }
    const miss = Promise.withResolvers<Portions>();
    misses.set(id, miss);
    undecided.delete(id);
    send();
    return miss.promise;
  };
  const cached = portionsCache(load);
  const results = await Promise.allSettled(unique.map((id) => cached(id).finally(() => {
    undecided.delete(id);
    send();
  })));
  return new Map(unique.flatMap((id, i) => {
    const result = results[i];
    return result.status === "fulfilled" ? [[id, result.value] as const] : [];
  }));
}
