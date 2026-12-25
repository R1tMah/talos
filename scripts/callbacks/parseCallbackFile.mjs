import { roundKey } from "./roundKey.mjs";

const KINDS = ["OA", "Interview", "Recruiter"];

/**
 * Reads a cycle file ({ cycle, note, callbacks: [...] }) into the rounds to import, in file
 * order. Strings are kept exactly as written: nothing is trimmed or reworded, since the text
 * is the owner's own. Throws one error listing every problem, so nothing is half-imported
 * from a file with a typo in round 20.
 */
export function parseCallbackFile(json) {
  const problems = [];
  const list = json?.callbacks;
  if (!Array.isArray(list)) throw new Error("The file needs a callbacks list.");
  const rounds = list.map((c, i) => {
    const at = `callback ${i + 1}`;
    const optional = (key) => {
      const v = c?.[key];
      if (v == null) return null;
      if (typeof v !== "string") problems.push(`${at}: ${key} isn't text`);
      return v === "" ? null : v;
    };
    if (typeof c?.company !== "string" || !c.company.trim()) problems.push(`${at}: no company`);
    if (!KINDS.includes(c?.kind)) problems.push(`${at}: kind must be one of ${KINDS.join(", ")}`);
    if (!isDate(c?.date)) problems.push(`${at}: date must be a real YYYY-MM-DD`);
    if (c?.debrief != null && typeof c.debrief !== "string") problems.push(`${at}: debrief isn't text`);
    const notes = c?.notes ?? [];
    if (!Array.isArray(notes)) problems.push(`${at}: notes must be a list`);
    else notes.forEach((n, j) => {
      if (typeof n !== "string" || !n.trim()) problems.push(`${at}: note ${j + 1} is empty`);
    });
    return {
      company: c?.company,
      kind: c?.kind,
      date: c?.date,
      score: optional("score"),
      outcome: optional("outcome"),
      debrief: c?.debrief ?? "",
      notes: Array.isArray(notes) ? notes : [],
    };
  });
  const seen = new Set();
  rounds.forEach((r, i) => {
    const k = roundKey(r);
    if (seen.has(k)) problems.push(`callback ${i + 1}: repeats an earlier one (same company, kind and date)`);
    seen.add(k);
  });
  if (problems.length) throw new Error(`${problems.length} problem(s) in the file:\n- ${problems.join("\n- ")}`);
  return rounds;
}

function isDate(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
