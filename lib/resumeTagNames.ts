import type { BaseTag } from "./resumeBaseTags";

/** "Clinical, Teaching" for an item's tags, by base name; keys no live base has are left out. "" when none are left. */
export function tagNames(tags: string[], bases: BaseTag[]): string {
  return bases.filter((b) => tags.includes(b.key)).map((b) => b.label).join(", ");
}
