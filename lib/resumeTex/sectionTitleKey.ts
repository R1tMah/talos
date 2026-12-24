import { latexToPlain } from "./escape";

/**
 * A section title as compared: read as plain text when it's written in LaTeX (`R\&D` → `R&D`),
 * then lowercased, whitespace collapsed and trimmed. So "Clinical  Rotations" in a section order
 * and an entry of kind `custom:clinical rotations` are one section, and `\&` reads as sectionKind()
 * reads it.
 */
export function sectionTitleKey(title: string): string {
  const p = latexToPlain(title);
  return (p.ok ? p.plain : title).toLowerCase().replace(/\s+/g, " ").trim();
}
