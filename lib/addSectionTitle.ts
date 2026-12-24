import { resolveSection } from "./resumeTex/index";

/**
 * A section order with one title added at the end, or why it can't be: a blank title, one over
 * 100 characters, a section already in the order (same section, any spelling), or a 13th title
 * (the database keeps at most 12).
 */
export function addSectionTitle(order: string[], title: string): { order: string[] } | { problem: string } {
  const t = title.replace(/\s+/g, " ").trim();
  const s = resolveSection(t);
  if (!s) return { problem: "Type a section title." };
  if (t.length > 100) return { problem: "A section title is at most 100 characters." };
  if (order.some((x) => resolveSection(x)?.key === s.key)) return { problem: `This template already has that section.` };
  if (order.length >= 12) return { problem: "A template has at most 12 sections." };
  return { order: [...order, t] };
}
