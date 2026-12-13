import type { Intent, OnboardingStore } from "./types";

/**
 * The intent step's save: at least one answer ("Something else" counts, typed text or not).
 * The text is kept only with "Something else" picked. The event says whether there was text,
 * never what it was. Throws when the answers didn't save, so the step doesn't move on.
 */
export async function saveIntents(
  intents: readonly Intent[],
  otherText: string,
  store: Pick<OnboardingStore, "setIntents" | "logEvent">,
): Promise<"saved" | "none"> {
  if (!intents.length) return "none";
  const other = intents.includes("other") ? otherText.trim() || null : null;
  await store.setIntents([...intents], other);
  await store.logEvent("intent_chosen", { intents, other_text: other !== null });
  return "saved";
}
