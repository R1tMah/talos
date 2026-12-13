import { ARRIVAL_KEY } from "./ARRIVAL_KEY";

/** Asks the next TALOS page to play its entrance. Storage can be blocked: then it just doesn't. */
export function markArrival(storage: Pick<Storage, "setItem">) {
  try {
    storage.setItem(ARRIVAL_KEY, "1");
  } catch {}
}
