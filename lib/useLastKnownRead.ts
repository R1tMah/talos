"use client";

import { useCallback, useState, useSyncExternalStore } from "react";
import type { LastKnown } from "./lastKnown";

/**
 * A read that starts from its last known answer (lib/lastKnown.ts). `data` is that answer until
 * `run`'s read lands; `failed` is this screen's latest read failing, shown the way it always was,
 * while the remembered data stays. `fresh` is true once a read answered since this screen
 * mounted: anything that writes on top of the data waits for it. `run` takes a load that throws
 * when the read fails, and answers whether it didn't.
 */
export function useLastKnownRead<T>(store: LastKnown<T>) {
  const data = useSyncExternalStore(store.subscribe, store.get, () => null);
  const [failed, setFailed] = useState(false);
  const [fresh, setFresh] = useState(false);

  const run = useCallback(async (load: () => Promise<T>) => {
    const read = store.begin();
    let v: T;
    try {
      v = await load();
    } catch {
      if (read.fail()) setFailed(true);
      return false;
    }
    if (read.answer(v)) setFailed(false);
    // Or a read begun later already answered: what's shown is fresh either way.
    setFresh(true);
    return true;
  }, [store]);

  return { data, failed, fresh, run };
}
