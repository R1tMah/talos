import { newKey, type Draft } from "./resumeBuilder";

export type SkillEdit =
  | { op: "add"; category: string; body: string; bankId: string | null }
  | { op: "set"; key: string; category?: string; body?: string; bankId?: string | null }
  | { op: "move"; key: string; dir: -1 | 1 }
  | { op: "remove"; key: string };

/**
 * One change to a draft's skill lines. A line added here has no origin, so it reads as added
 * and Reset to base has nothing to go back to. A set may leave a bank id that no longer matches
 * the text: bankSkillFor checks the text too, so a stale id is never used.
 */
export function editDraftSkills(draft: Draft, e: SkillEdit): Draft {
  const skills = [...draft.skills];
  const i = "key" in e ? skills.findIndex((l) => l.key === e.key) : -1;
  if (e.op === "add") {
    skills.push({ key: newKey("s"), category: e.category, body: e.body, bankId: e.bankId, origin: null });
  } else if (i < 0) {
    return draft;
  } else if (e.op === "set") {
    const l = skills[i];
    skills[i] = { ...l, category: e.category ?? l.category, body: e.body ?? l.body, bankId: e.bankId !== undefined ? e.bankId : l.bankId };
  } else if (e.op === "move") {
    const j = i + e.dir;
    if (j < 0 || j >= skills.length) return draft;
    [skills[i], skills[j]] = [skills[j], skills[i]];
  } else {
    skills.splice(i, 1);
  }
  return { ...draft, skills };
}
