import { customTitle } from "./customTitle";
import { sectionTitleKey } from "./sectionTitleKey";

/**
 * Which section an entry of this kind renders in, as resolveSection()'s `key`: "experience",
 * "projects", "education", "certifications", or "custom:<title key>" for a custom section. Null
 * for a kind the generator doesn't know.
 */
export function entrySection(kind: string): string | null {
  if (kind === "experience" || kind === "education") return kind;
  if (kind === "project") return "projects";
  if (kind === "certification") return "certifications";
  const title = customTitle(kind);
  return title ? `custom:${sectionTitleKey(title)}` : null;
}
