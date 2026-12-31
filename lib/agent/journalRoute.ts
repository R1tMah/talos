import { addDays } from "@/lib/date";
import type { JournalDestination } from "./JournalDestination";
import { journalDestinations } from "./journalDestinations";
import { journalLabel } from "./journalLabel";
import { normalizeJournalName } from "./normalizeJournalName";
import type { Ctx } from "./tools/Ctx";

export type JournalRoute =
  | { kind: "save"; destination: JournalDestination; body: string; date: string }
  | { kind: "ask"; body: string; date: string; options: JournalDestination[] }
  | { kind: "failed"; detail: string };

const BUILT_IN: Record<string, JournalDestination["kind"] | null> = {
  "work journal": "journal",
  "personal journal": "personal",
  personal: "personal",
  diary: "personal",
  // Names no journal: the user picks one.
  "journal entry": null,
  journal: null,
};

/**
 * Where a Chat message's journal entry goes, decided by code alone, before any model call; null
 * when the message isn't a journal entry. A journal chip or a label naming a journal this account
 * has saves there. A label that names none of theirs (a bare "journal:", "work journal:" for anyone
 * but the owner, a custom name two journals share) asks instead of guessing, and never means Work.
 * `ctx.journal` is the answer to that question.
 */
export function journalRoute(ctx: Ctx): JournalRoute | null {
  const options = journalDestinations(ctx);
  const label = journalLabel(ctx.text, ctx.customJournals ?? []);
  const body = label ? label.body : ctx.text;
  const date = ctx.journalDate && (ctx.journalDate === ctx.today || ctx.journalDate === addDays(ctx.today, -1)) ? ctx.journalDate : ctx.today;

  if (ctx.journal != null) {
    const picked = options.find((d) => d.key === ctx.journal);
    if (!picked) return { kind: "ask", body, date, options };
    return save(picked, body, date);
  }

  if (ctx.tab === "journal" || ctx.tab === "personal") {
    const chosen = options.find((d) => d.kind === ctx.tab);
    return chosen ? save(chosen, body, date) : ask(body, date, options);
  }

  if (!label) return null;
  if (label.custom) {
    const want = normalizeJournalName(label.custom);
    const same = (ctx.customJournals ?? []).filter((j) => normalizeJournalName(j.name) === want);
    const chosen = same.length === 1 ? options.find((d) => d.journalId === same[0].id) : undefined;
    return chosen ? save(chosen, body, date) : ask(body, date, options);
  }
  const kind = BUILT_IN[label.builtIn!];
  const chosen = kind ? options.find((d) => d.kind === kind) : undefined;
  return chosen ? save(chosen, body, date) : ask(body, date, options);
}

function save(destination: JournalDestination, body: string, date: string): JournalRoute {
  if (!body.trim()) return { kind: "failed", detail: "The note is empty." };
  return { kind: "save", destination, body, date };
}

function ask(body: string, date: string, options: JournalDestination[]): JournalRoute {
  if (!body.trim()) return { kind: "failed", detail: "The note is empty." };
  return { kind: "ask", body, date, options };
}
