import type { CustomJournal } from "@/lib/journals";

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Longest first, so "work journal" wins over "journal". The separator is required: a message that
// merely starts with the word ("journaling helped") isn't labelled.
const BUILT_IN = /^\s*(work journal|personal journal|journal entry|personal|diary|journal)\s*[:\-–—]\s*/i;

/**
 * A leading journal label on a Chat message and the words after it, byte for byte. A custom
 * journal's name is tried first, longest first (names can't collide with the built-in words:
 * RESERVED_JOURNAL_NAMES), so "Book notes:" beats "Book:". `custom` is the name as typed.
 */
export function journalLabel(text: string, journals: readonly CustomJournal[]): { builtIn?: string; custom?: string; body: string } | null {
  const names = [...new Set(journals.map((j) => j.name.trim()))].sort((a, b) => b.length - a.length);
  for (const name of names) {
    const m = text.match(new RegExp(`^\\s*(${escapeRegex(name)})\\s*[:\\-–—][ \\t]*`, "i"));
    if (m) return { custom: m[1], body: text.slice(m[0].length) };
  }
  const b = text.match(BUILT_IN);
  return b ? { builtIn: b[1].toLowerCase(), body: text.slice(b[0].length) } : null;
}
