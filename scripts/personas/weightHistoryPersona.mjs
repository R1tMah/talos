import { setUpAccount } from "./setUpAccount.mjs";
import { weightHistoryFixture } from "./weightHistoryFixture.mjs";

/**
 * 10F: two-plus years of made-up Weight history (weightHistoryFixture), written through the
 * app's own write functions so Undo and the actions log see it like typed records.
 */
export const weightHistoryPersona = {
  name: "weight-history",
  timezone: "America/Chicago",
  test: "Weight with a long history: partial and missing weeks, a month-long gap, notes, phases and breaks, finding a week over a year back",
  async seed(w) {
    await setUpAccount(w, { timezone: "America/Chicago", intents: ["shape"] });
    const { weighIns, notes, phases, breaks } = weightHistoryFixture(w.today);
    // Oldest first, each with its end, so adding one never closes another.
    for (const p of phases) {
      await w.save("add_phase", { p_start: p.start, p_end: p.end, p_name: p.name, p_calories: p.calories, p_protein: p.protein, p_description: p.description });
    }
    for (const b of breaks) await w.save("save_break", { p_start: b.start, p_end: b.end, p_label: b.label });
    for (const e of weighIns) await w.save("save_weight", { p_date: e.date, p_weight_lb: e.lb, p_note: e.note ?? null });
    for (const n of notes) await w.save("add_note", { p_kind: "weight", p_date: n.date, p_body: n.body });
  },
};
