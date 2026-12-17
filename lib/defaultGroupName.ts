/** "Weight & Runs", "Weight, Runs & Chess": the name a new group starts with. */
export function defaultGroupName(titles: string[]): string {
  if (titles.length < 2) return titles[0] ?? "Group";
  return `${titles.slice(0, -1).join(", ")} & ${titles[titles.length - 1]}`.slice(0, 40);
}
