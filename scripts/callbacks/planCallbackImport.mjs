import { roundKey } from "./roundKey.mjs";

/**
 * What an import would do, round by round, given the live callbacks already in the account
 * (each with its debrief and its live top-level updates, oldest first).
 *
 * - add: no live round with the same company (ignoring case), kind and date.
 * - finish: the round is there but a run stopped part way: its debrief is still empty, its
 *   updates are the file's first few notes, or it isn't linked to the application it names
 *   (`appIds`: file key → the account's row, for applications already there). Only what's
 *   missing gets written.
 * - skip: the round is there with everything the file has.
 * - differs: the round is there with a different debrief or different updates. Left alone:
 *   it was edited in the app, and the import never overwrites what's in the account.
 */
export function planCallbackImport(rounds, existing, appIds = new Map()) {
  const byKey = new Map(existing.map((e) => [roundKey(e), e]));
  return rounds.map((round) => {
    const e = byKey.get(roundKey(round));
    if (!e) return { type: "add", round };
    const have = e.debrief ?? "";
    const debriefDiffers = have !== "" && have !== round.debrief;
    const prefix = e.notes.length <= round.notes.length && e.notes.every((n, i) => n === round.notes[i]);
    if (debriefDiffers || !prefix) return { type: "differs", round, id: e.id, reason: debriefDiffers ? "debrief" : "updates" };
    const debrief = have === "" && round.debrief !== "" ? round.debrief : null;
    const notes = round.notes.slice(e.notes.length);
    const app = round.application ? appIds.get(round.application) : undefined;
    const link = app !== undefined && e.applicationId !== app;
    if (debrief === null && notes.length === 0 && !link) return { type: "skip", round, id: e.id };
    return { type: "finish", round, id: e.id, debrief, notes, link };
  });
}
