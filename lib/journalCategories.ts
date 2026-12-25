import type { JournalCategory } from "./JournalCategory";
import { journalCategoryHref } from "./journalCategoryHref";
import type { CustomJournal } from "./journals";

/** Every category this account can file an entry in, in chip order: Work and Content are the owner's alone. */
export function journalCategories(owner: boolean, journals: readonly CustomJournal[] | null): JournalCategory[] {
  const builtIn: [string, string, string][] = [
    ["uncategorized", "Uncategorized", "list"],
    ["personal", "Personal", "book"],
    ...(owner ? [["journal", "Work", "briefcase"], ["content", "Content", "sparkles"]] as [string, string, string][] : []),
  ];
  return [
    ...builtIn.map(([key, label, icon]) => ({ key, label, icon, href: journalCategoryHref(key) })),
    ...(journals ?? []).map((j) => ({ key: j.id, label: j.name, icon: j.icon ?? "book", href: journalCategoryHref(j.id) })),
  ];
}
