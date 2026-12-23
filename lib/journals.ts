import { ARCHIVABLE, CHAT_TABS, ONCE_IN_A_WHILE } from "./tabs";

export interface CustomJournal {
  id: string;
  name: string;
  icon?: string | null;
  dashboard_pinned?: boolean | null;
}

const EXTRA_RESERVED = [
  "content idea", "content ideas",
  "work", "work journal", "journal", "journals",
  "personal journal", "diary",
  "add to talos", "talos improvement", "talos improvements", "talos idea",
  "eod", "end of day", "end of the day",
  "weigh in", "weigh-in", "lifts", "workout", "workouts",
  "food", "meal", "meals", "calories", "protein",
  "lc", "leet code", "neetcode", "neet code",
  "run", "running",
  "application", "apps", "applied", "apply",
  "callback", "interview", "interviews", "oa",
  "system design", "ai-assisted", "ai assisted",
  "long term", "long-term",
  "experience", "recommendation", "recommendations", "recs", "to try",
  "subscription", "subs", "subscribe",
  "spend", "spent", "money", "purchase", "purchases", "finances",
  "reminders", "reminder", "long-term reminders", "letters", "future letters",
  "chess", "watch", "settings",
];

/** Lowercased names that collide with built-in tabs, chat aliases or prefixes. */
export const RESERVED_JOURNAL_NAMES: ReadonlySet<string> = new Set([
  ...ARCHIVABLE.flatMap((t) => [t.key.toLowerCase(), t.label.toLowerCase()]),
  ...CHAT_TABS.flatMap((t) => [t.key.toLowerCase(), t.label.toLowerCase()]),
  ...ONCE_IN_A_WHILE.flatMap((t) => [t.key.toLowerCase(), t.label.toLowerCase()]),
  ...EXTRA_RESERVED,
]);

export function validateJournalName(
  raw: string,
  existing: readonly CustomJournal[],
  excludeId?: string,
): { ok: true; name: string } | { ok: false; error: string } {
  const name = raw.trim();
  if (!name) return { ok: false, error: "Give it a name." };
  if (name.length > 40) return { ok: false, error: "Names are at most 40 characters." };
  if (/[:\r\n]/.test(name)) return { ok: false, error: "Names can't contain colons." };
  if (RESERVED_JOURNAL_NAMES.has(name.toLowerCase())) {
    return { ok: false, error: `"${name}" is already used by another tab or command.` };
  }
  const taken = existing.find((j) => j.id !== excludeId && j.name.toLowerCase() === name.toLowerCase());
  if (taken) return { ok: false, error: `You already have a "${taken.name}" journal.` };
  return { ok: true, name };
}

export function findCustomJournal(journals: readonly CustomJournal[], name: unknown): CustomJournal | null {
  if (typeof name !== "string") return null;
  const want = name.trim().toLowerCase();
  if (!want) return null;
  return journals.find((j) => j.name.toLowerCase() === want) ?? null;
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Matches a leading "<journal name>: ..." (or -, –, —) prefix against the user's custom
 * journals, longest name first. Returns the journal and the verbatim text after the separator.
 */
export function matchCustomJournalPrefix(
  text: string,
  journals: readonly CustomJournal[],
): { journal: CustomJournal; body: string } | null {
  const sorted = [...journals].sort((a, b) => b.name.length - a.name.length);
  for (const journal of sorted) {
    const re = new RegExp(`^\\s*${escapeRegex(journal.name)}\\s*[:\\-–—][ \\t]*`, "i");
    const m = text.match(re);
    if (m) return { journal, body: text.slice(m[0].length) };
  }
  return null;
}
