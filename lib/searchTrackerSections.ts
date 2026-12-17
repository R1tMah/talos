import { foldForSearch, type Folded } from "./foldForSearch";
import type { PickerSection, PickerTracker } from "./trackerPickerSections";
import { TRACKER_SEARCH_ALIASES } from "./trackerSearchAliases";

/** [start, end) in the text as shown. */
export type Mark = [number, number];

export interface TrackerHit {
  tracker: PickerTracker;
  /** In the tracker's title. */
  marks: Mark[];
  /** 0: every word typed starts a word of its title or section; 1: some only start an alias; 2: some only appear mid-word. */
  rank: number;
}

export interface SectionHit {
  section: PickerSection;
  /** In the section's label. */
  marks: Mark[];
  trackers: TrackerHit[];
}

const WORD_START = 0;
const ALIAS = 1;
const ANYWHERE = 2;

function locate(f: Folded, word: string): { rank: number; mark: Mark } | null {
  let first: number | null = null;
  for (let at = f.text.indexOf(word); at >= 0; at = f.text.indexOf(word, at + 1)) {
    first ??= at;
    if (f.starts.has(at)) return { rank: WORD_START, mark: [f.from[at][0], f.from[at + word.length - 1][1]] };
  }
  return first === null ? null : { rank: ANYWHERE, mark: [f.from[first][0], f.from[first + word.length - 1][1]] };
}

function merge(marks: Mark[]): Mark[] {
  const out: Mark[] = [];
  for (const m of [...marks].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && m[0] <= last[1]) last[1] = Math.max(last[1], m[1]);
    else out.push([...m]);
  }
  return out;
}

/**
 * The group sheet's tracker search. Each word typed must match the tracker's title, its section's
 * name (so "fitness" finds everything in Fitness) or one of its aliases; case, accents, spacing and
 * punctuation don't count. Trackers whose every word starts a word come first, then alias matches,
 * then those matched mid-word; sections keep their order unless one has better matches.
 * Null when nothing is typed: the tree shows as it is.
 */
export function searchTrackerSections(
  sections: readonly PickerSection[],
  query: string,
  aliases: Readonly<Record<string, readonly string[]>> = TRACKER_SEARCH_ALIASES,
): SectionHit[] | null {
  const words = foldForSearch(query).text.split(" ").filter(Boolean);
  if (!words.length) return null;
  const hits: { hit: SectionHit; best: number; index: number }[] = [];
  sections.forEach((section, index) => {
    const name = section.name ?? section.label;
    // Marks land in the label only where it shows the name ("In Fitness"), not "In this group".
    const offset = section.label.endsWith(name) ? section.label.length - name.length : null;
    const sectionText = foldForSearch(name);
    const sectionMarks: Mark[] = [];
    const trackers: TrackerHit[] = [];
    section.trackers.forEach((tracker) => {
      const title = foldForSearch(tracker.title);
      const aliasTexts = (aliases[tracker.id] ?? []).map(foldForSearch);
      const marks: Mark[] = [];
      const fromSection: Mark[] = [];
      let rank = WORD_START;
      for (const word of words) {
        const inTitle = locate(title, word);
        const inSection = locate(sectionText, word);
        const inAlias = aliasTexts.some((a) => locate(a, word)?.rank === WORD_START);
        if (!inTitle && !inSection && !inAlias) return;
        if (inTitle) marks.push(inTitle.mark);
        if (inSection) fromSection.push(inSection.mark);
        rank = Math.max(rank, Math.min(inTitle?.rank ?? ANYWHERE, inSection?.rank ?? ANYWHERE, inAlias ? ALIAS : ANYWHERE));
      }
      sectionMarks.push(...fromSection);
      trackers.push({ tracker, marks: merge(marks), rank });
    });
    if (!trackers.length) return;
    trackers.sort((a, b) => a.rank - b.rank);
    const marks = offset === null ? [] : merge(sectionMarks).map(([a, b]): Mark => [a + offset, b + offset]);
    hits.push({ hit: { section, marks, trackers }, best: trackers[0].rank, index });
  });
  return hits.sort((a, b) => a.best - b.best || a.index - b.index).map((h) => h.hit);
}
