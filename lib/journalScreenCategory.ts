/** Which list the Journals page shows for its `?category=`: anything unknown is every entry. */
export function journalScreenCategory(category: unknown): "all" | "uncategorized" | "journal" | "content" {
  if (category === "uncategorized" || category === "content") return category;
  if (category === "work") return "journal";
  return "all";
}
