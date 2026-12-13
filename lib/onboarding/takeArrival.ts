import { ARRIVAL_KEY } from "./ARRIVAL_KEY";

/** Whether an entrance was asked for, clearing the ask so it plays only once. */
export function takeArrival(storage: Pick<Storage, "getItem" | "removeItem">): boolean {
  try {
    const asked = storage.getItem(ARRIVAL_KEY) !== null;
    if (asked) storage.removeItem(ARRIVAL_KEY);
    return asked;
  } catch {
    return false;
  }
}
