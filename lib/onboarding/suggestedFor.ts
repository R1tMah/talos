import { INTENT_OPTIONS } from "./INTENT_OPTIONS";

/** The first chosen area that turns this tracker on, as the picker says it, or null. */
export function suggestedFor(key: string, intents: readonly string[]): string | null {
  const area = INTENT_OPTIONS.find((o) => intents.includes(o.key) && o.tabs.includes(key));
  return area ? `Suggested for ${area.label}` : null;
}
