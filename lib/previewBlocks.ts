import { resolveSection, toPlainText, type Selection } from "./resumeTex/index";

/** One section of the readable preview: its plain text exactly as toPlainText gives it, split for display. */
export interface PreviewBlock {
  text: string;
  heading: string;
  /** Each entry's lines; a bullet's leading "- " is dropped. */
  entries: { lines: { text: string; bullet: boolean }[] }[];
}

/**
 * The draft's plain text, section by section, for the résumé-like preview. Built from
 * toPlainText one section at a time (with its own rules: first title per key wins, empty
 * sections skipped), so the blocks' text joined by blank lines is exactly toPlainText's, which
 * is what Download .txt saves and Copy as prompt's base text is.
 */
export function previewBlocks(template: { sectionOrder: string[] }, selection: Selection): PreviewBlock[] {
  const order = selection.sectionOrder && selection.sectionOrder.length ? selection.sectionOrder : template.sectionOrder;
  const done = new Set<string>();
  const out: PreviewBlock[] = [];
  for (const title of order) {
    const s = resolveSection(title);
    if (!s || done.has(s.key)) continue;
    done.add(s.key);
    const text = toPlainText({ sectionOrder: [title] }, { ...selection, sectionOrder: [title] });
    if (!text) continue;
    const [heading, ...rest] = text.split("\n");
    out.push({
      text,
      heading,
      entries: rest.join("\n").split("\n\n").map((chunk) => ({
        lines: chunk.split("\n").map((l) => (l.startsWith("- ") ? { text: l.slice(2), bullet: true } : { text: l, bullet: false })),
      })),
    });
  }
  return out;
}
