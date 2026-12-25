/**
 * Where a category's filtered list lives. Personal and custom journals keep their own pages
 * (archive and export, or the category's settings); the rest are the Journals page with a filter.
 */
export function journalCategoryHref(key: string): string {
  if (key === "all") return "/tabs/journals";
  if (key === "uncategorized") return "/tabs/journals?category=uncategorized";
  if (key === "personal") return "/tabs/personal";
  if (key === "journal") return "/tabs/journals?category=work";
  if (key === "content") return "/tabs/journals?category=content";
  return `/tabs/journals/${encodeURIComponent(key)}`;
}
