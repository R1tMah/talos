import { baseKey } from "./resumeBaseKey";

export interface BaseTag {
  key: string;
  /** The base's name, as the user wrote it; names joined with " / " when two bases share a key. */
  label: string;
}

/**
 * The tags the bank offers: one per live base, labelled with its name, in the bases' order. A
 * removed base isn't listed, so its toggle is gone, though items keep its key.
 */
export function baseTags(templates: { id: string; name: string; tagKey: string | null }[]): BaseTag[] {
  const out: BaseTag[] = [];
  for (const t of templates) {
    const key = baseKey(t);
    const same = out.find((x) => x.key === key);
    if (same) same.label = `${same.label} / ${t.name}`;
    else out.push({ key, label: t.name });
  }
  return out;
}
