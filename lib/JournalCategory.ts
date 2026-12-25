/**
 * One category an entry can be filed in, as a chip shows it. `key` is what the entry editor saves
 * as its destination: a built-in kind (Work is `journal`, the owner's original Work Journal), or
 * a custom journal's id.
 */
export interface JournalCategory {
  key: string;
  label: string;
  icon?: string;
  href: string;
}
