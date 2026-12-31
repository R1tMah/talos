import { verbatim } from "../verbatim";

/** The owner's phrases from a model-proposed list: kept only when they appear in the message. */
export function ownWords(xs: unknown, text: string): { kept: string[]; dropped: string[] } {
  const kept: string[] = [], dropped: string[] = [];
  for (const x of Array.isArray(xs) ? xs : []) {
    if (typeof x !== "string" || !x.trim()) continue;
    const v = verbatim(x.trim(), text);
    if (v) kept.push(v);
    else dropped.push(x.trim());
  }
  return { kept, dropped };
}
