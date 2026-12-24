/**
 * A section title as compared: lowercase, `\&` read as `&`, whitespace collapsed and trimmed.
 * The same reading sectionKind() gives a title, so "Clinical  Rotations" and "clinical rotations"
 * are one section.
 */
export function sectionTitleKey(title: string): string {
  return title.toLowerCase().replace(/\\&/g, "&").replace(/\s+/g, " ").trim();
}
