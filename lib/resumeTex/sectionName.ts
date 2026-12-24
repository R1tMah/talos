import { customTitle } from "./customTitle";

/** How a message names the section an entry needs: "projects", "certifications", "“Publications”". */
export function sectionName(kind: string): string {
  const title = customTitle(kind);
  if (title !== null) return `“${title}”`;
  return kind === "project" ? "projects" : kind === "certification" ? "certifications" : kind;
}
