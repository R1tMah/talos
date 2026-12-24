import type { Json } from "./database.types";
import { toPlainText, type Selection } from "./resumeTex/index";

/**
 * A saved resume's plain text for Copy as prompt, from its frozen selection alone: never the
 * bank or the template as they are now, and never the header (contact details). Null when the
 * row has no readable selection (a PDF-only upload).
 */
export function snapshotText(selection: Json | null): string | null {
  if (!selection || typeof selection !== "object" || Array.isArray(selection)) return null;
  const sel = selection as unknown as Selection;
  if (!Array.isArray(sel.entries) || !Array.isArray(sel.skillLines)) return null;
  // Every builder snapshot carries its section order; this order is only for one that doesn't.
  return toPlainText({ sectionOrder: ["Education", "Experience", "Projects", "Skills"] }, sel);
}
