/**
 * A stand-in for `next/cache` in unit tests, which run outside Next and so have no data cache:
 * `unstable_cache` keyed like Next's (callback source, key parts, arguments), held in `store`.
 * Mock with `vi.mock("next/cache", () => import("../helpers/fakeNextCache").then((m) => m.fakeNextCache))`.
 */
export const fakeNextCache = {
  store: new Map<string, string>(),
  unstable_cache<A extends unknown[], R>(cb: (...args: A) => Promise<R>, keyParts: string[] = []) {
    return async (...args: A): Promise<R> => {
      const key = `${cb.toString()}-${keyParts.join(",")}-${JSON.stringify(args)}`;
      const hit = fakeNextCache.store.get(key);
      if (hit !== undefined) return JSON.parse(hit);
      const result = await cb(...args);
      fakeNextCache.store.set(key, JSON.stringify(result));
      return result;
    };
  },
};
