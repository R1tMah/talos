import { SEED_MARKER } from "./seedGroups";

/**
 * Whether the first-load grouping still has to run: the order is read and has no marker yet.
 * `off` is the owner's onboarding preview, which shows the dashboard but must never write.
 */
export function seedNeeded(order: readonly string[] | null, off = false): boolean {
  return !off && !!order && !order.includes(SEED_MARKER);
}
