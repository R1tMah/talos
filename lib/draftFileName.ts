/** "resume-northwind-clinic-nursing.txt": the job's company (if any) and the base's name, never a person's name. */
export function draftFileName(company: string | null, baseName: string, ext: "txt" | "tex"): string {
  const slug = (s: string) =>
    s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  const parts = ["resume", company ? slug(company) : "", slug(baseName)].filter(Boolean);
  return `${parts.join("-")}.${ext}`;
}
