import { resolveSection } from "./resumeTex/index";

/**
 * Why a title can't start a custom section, or null. It needs 1 to 100 characters, and can't be
 * a built-in section's title ("Experience", "Skills", "Certifications"…): a section order item
 * with that title prints the built-in section, so the custom entries would never show.
 */
export function customSectionProblem(title: string): string | null {
  const t = title.replace(/\s+/g, " ").trim();
  if (!t) return "Give the section a title.";
  if (t.length > 100) return "A section title is at most 100 characters.";
  const s = resolveSection(t);
  if (s && s.kind !== "custom") return `“${t}” is already a section. Add the entry there instead.`;
  return null;
}
