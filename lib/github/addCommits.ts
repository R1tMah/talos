import type { Commit } from "./Commit";

/** The next page after what's shown. A commit made in between shifts the pages, so the last one shown can come again. */
export function addCommits(shown: Commit[], next: Commit[]): Commit[] {
  const seen = new Set(shown.map((c) => c.sha));
  return [...shown, ...next.filter((c) => !seen.has(c.sha))];
}
