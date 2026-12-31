import type { useCardRows } from "../useCardRows";
import type { ExampleCard } from "./ExampleCard";

type Reads = ReturnType<typeof useCardRows>;

/**
 * Whether a card has numbers of the user's own: true (real data, or a read that failed, which says
 * so rather than hide behind an example), false (read, and nothing there yet), or null while it
 * loads, so an example never flashes in front of real numbers. Food log counts saved foods and
 * meals too, so a day with nothing eaten yet isn't mistaken for a new account.
 */
export function cardHasOwnData(card: ExampleCard | "custom-journal", r: Reads, journalId?: string): boolean | null {
  const s = r.stats;
  const fromStats = (has: (st: NonNullable<Reads["stats"]>) => boolean) => (r.failed ? true : s ? has(s) : null);
  const fromRows = (read: { rows: unknown[] | null; failed: boolean }) => (read.failed ? true : read.rows ? read.rows.length > 0 : null);
  // A failed recruiting read counts as data too, for the same reason.
  const fromRecruiting = (has: (st: NonNullable<Reads["stats"]>, rc: NonNullable<NonNullable<Reads["stats"]>["recruiting"]>) => boolean) =>
    fromStats((st) => (st.recruiting ? has(st, st.recruiting) : true));
  const letters = r.lettersRead === "failed" ? true : null;
  switch (card) {
    case "weight": return fromStats((st) => st.weight.latest != null);
    case "lifts": return r.liftoff.failed ? true : r.liftoff.data ? r.liftoff.data.last != null : null;
    case "nutrition": return fromStats((st) => st.nutrition.cal > 0 || st.nutrition.p > 0 || st.nutrition.meals > 0 || st.nutrition.foods > 0);
    case "meals": return fromStats((st) => st.nutrition.meals > 0);
    case "foods": return fromStats((st) => st.nutrition.foods > 0);
    case "runs": return fromStats((st) => st.runs.last != null);
    case "applications": return fromRecruiting((st, rc) => rc.active.total > 0 || (st.applications?.total ?? 0) > 0);
    case "callbacks": return fromRecruiting((_, rc) => rc.eventsLogged > 0);
    // Preparation with LeetCode or a mock logged has numbers of its own, whichever sections are on.
    case "prep": return r.mocks.rows?.length ? true : fromRecruiting((st, rc) =>
      !rc.prep || rc.prep.month.entries > 0 || rc.prep.week.entries > 0
      || st.leetcode.total > 0 || st.leetcode.redo > 0 || st.notes.sysdesign.n > 0 || st.notes.aiassisted.n > 0);
    case "personal": return fromStats((st) => [st.notes.personal, st.notes.uncategorized, st.notes.journal, st.notes.content, ...Object.values(st.customNotes)].some((j) => (j?.n ?? 0) > 0));
    case "custom-journal": return fromStats((st) => (st.customNotes[journalId ?? ""]?.n ?? 0) > 0);
    case "learning": return fromRows(r.learning);
    case "reminders": return fromRows(r.longTerm);
    case "experiences": case "experiences-done": return fromRows(r.recs);
    // Chess reads chess.com for an account the user named: there's no empty account to stand in for.
    case "chess": return r.chess.failed || r.chess.data ? true : null;
    // GitHub reads the owner's own account, so a 0 there is real.
    case "github": return r.github.figures || r.github.problem ? true : null;
    case "letters": return r.letters ? r.letters.sealed > 0 || r.letters.opened > 0 : letters;
    case "letters-opened": return r.letters ? r.letters.opened > 0 || r.letters.sealed > 0 : letters;
  }
}
