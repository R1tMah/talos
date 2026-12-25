import type { BaseSelection } from "./resumeBank";

/** What Update base would change, by bank id: what's added, what's removed, and whether only the order moved. */
export interface BaseChange {
  entriesAdded: number;
  entriesRemoved: number;
  bulletsAdded: number;
  bulletsRemoved: number;
  skillsAdded: number;
  skillsRemoved: number;
  reordered: boolean;
}

/** The current base against the one Update base would write. A bullet counts under its entry, so moving one entry's bullets elsewhere is a removal and an addition. */
export function baseChange(current: BaseSelection, next: BaseSelection): BaseChange {
  const ids = (s: BaseSelection) => s.entries.map((e) => e.entry_id);
  const bullets = (s: BaseSelection) => s.entries.flatMap((e) => e.bullet_ids.map((b) => `${e.entry_id}/${b}`));
  const diff = (a: string[], b: string[]) => {
    const inA = new Set(a);
    const inB = new Set(b);
    return { added: b.filter((x) => !inA.has(x)).length, removed: a.filter((x) => !inB.has(x)).length };
  };
  const e = diff(ids(current), ids(next));
  const b = diff(bullets(current), bullets(next));
  const s = diff(current.skill_lines, next.skill_lines);
  const changed = e.added + e.removed + b.added + b.removed + s.added + s.removed > 0;
  const same = JSON.stringify([ids(current), bullets(current), current.skill_lines]) === JSON.stringify([ids(next), bullets(next), next.skill_lines]);
  return {
    entriesAdded: e.added,
    entriesRemoved: e.removed,
    bulletsAdded: b.added,
    bulletsRemoved: b.removed,
    skillsAdded: s.added,
    skillsRemoved: s.removed,
    reordered: !changed && !same,
  };
}
