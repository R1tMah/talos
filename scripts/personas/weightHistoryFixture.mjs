import { addDays, daysBetween, weekStart } from "../../lib/date.ts";

/**
 * 10F's long Weight history, made up and non-identifying: about 113 weeks ending on `today` (a
 * logical date). Pure, so the `weight-history` persona's seed and the unit tests read the same
 * records and can't drift. Every edge 10F checks is in it:
 *
 * - partial weeks of 1 to 6 days, three single missing weeks, and a six-week gap with a break
 *   and a standalone note inside it;
 * - notes on weigh-in days (two on one day), standalone notes on days and in weeks without a
 *   weigh-in, a note whose text repeats its weigh-in's own note, and a long note (6+ lines, a
 *   blank line, leading spaces, a trailing space, non-ASCII);
 * - four phases with calorie and protein targets (one unnamed, one ending mid-week, the last
 *   open), open and closed breaks, a one-day break, a break ending on a weigh-in day;
 * - weigh-ins logged near midnight and either side of 4am, one after midnight on a Monday that
 *   counts for the Sunday before (the previous week), and 1:30am on each fall-back night and
 *   3:30am on each spring-forward night (America/Chicago), which count for the day before.
 *
 * `loggedAt` is the wall clock the weigh-in was taken at. The app's write functions stamp
 * `created_at` themselves, so on staging these rows carry the seed's time; the logical `date`
 * is what's stored, and `logicalDateOf(loggedAt)` must give it back.
 */
export function weightHistoryFixture(today) {
  const thisWeek = weekStart(today);
  const monday = (k) => addDays(thisWeek, 7 * k); // k ≤ 0: weeks back from this one
  const OLDEST = -112;

  // Days logged in a week, by weekday (0 = Monday). Everything not listed is a full week.
  const partial = { [-3]: [0, 1, 2, 3, 4, 6], [-5]: [0, 2, 3, 5, 6], [-9]: [1, 2, 4, 6], [-14]: [0, 3, 5], [-20]: [2, 6], [-27]: [4] };
  const missing = new Set([-7, -33, -60, -41, -42, -43, -44, -45, -46]);

  const phases = [
    { key: "cut1", start: monday(OLDEST), end: addDays(monday(-80), 6), name: "First cut", calories: 2100, protein: 180, description: "Slow cut. 2100 cal, 180 g protein.\nWalk 8k steps a day." },
    { key: "maint", start: monday(-79), end: addDays(monday(-60), 6), name: "Maintenance", calories: 2600, protein: 170, description: null },
    { key: "bulk", start: monday(-59), end: addDays(monday(-30), 2), name: "Lean bulk", calories: 2900, protein: 175, description: "Lean bulk through the spring.\n\n  - lift 4x a week\n  - keep steps up" },
    { key: "cut2", start: addDays(monday(-30), 3), end: null, name: null, calories: 2200, protein: 190, description: null },
  ];

  const breaks = [
    { key: "visit", start: addDays(monday(-90), 3), end: addDays(monday(-89), 1), label: "Family visit" },
    { key: "travel", start: addDays(monday(-46), 1), end: addDays(monday(-43), 6), label: "Summer travel, no scale" },
    { key: "holiday", start: addDays(monday(-24), 3), end: addDays(monday(-24), 3), label: "Holiday" },
    { key: "conference", start: addDays(monday(-12), 4), end: monday(-11), label: "Conference (ends on a weigh-in day)" },
    { key: "cold", start: addDays(today, -2), end: null, label: "Recovering from a cold" },
  ];

  // Weigh-ins taken at an unusual hour: the logical day they count for, and when they were taken.
  const odd = new Map();
  const at = (date, day, time) => odd.set(date, { day, time });
  at(addDays(monday(-2), 2), addDays(monday(-2), 2), "23:58"); // Wed just before midnight: Wed
  at(addDays(monday(-2), 3), addDays(monday(-2), 4), "00:40"); // after midnight Thu→Fri: Thu
  at(addDays(monday(-2), 4), addDays(monday(-2), 5), "03:59"); // a minute before 4am Sat: Fri
  at(addDays(monday(-2), 5), addDays(monday(-2), 5), "04:01"); // a minute after 4am Sat: Sat
  at(addDays(monday(-1), -1), monday(-1), "00:30"); // after midnight on a Monday: the Sunday before
  for (const sunday of dstSundays(monday(OLDEST), today)) {
    at(addDays(sunday.date, -1), sunday.date, sunday.kind === "fall" ? "01:30" : "03:30");
  }

  const weighIns = [];
  for (let k = OLDEST; k <= 0; k++) {
    if (missing.has(k)) continue;
    for (const d of partial[k] ?? [0, 1, 2, 3, 4, 5, 6]) {
      const date = addDays(monday(k), d);
      if (date > today) continue;
      weighIns.push({ date, lb: lbOn(date, monday(OLDEST)), note: /** @type {string | undefined} */ (undefined), loggedAt: odd.get(date) ?? { day: date, time: "07:30" } });
    }
  }

  // A weigh-in's own one-line note, on a few days (deterministic).
  const withNote = (i, note) => {
    if (weighIns[i]) weighIns[i].note = note;
  };
  const OWN = ["After a long run", "Late dinner", "Travel day", "Slept badly", "Felt great"];
  for (let i = 3; i < weighIns.length; i += 37) withNote(i, OWN[(i / 37 | 0) % OWN.length]);
  const repeatDay = addDays(monday(-6), 2);
  const repeat = weighIns.find((e) => e.date === repeatDay);
  repeat.note = "Felt flat, poor sleep";

  const LONG = [
    "Long reflection on the month:",
    "",
    "  Sleep was the main thing — under 6½ hours most nights.",
    "Steps were fine, 8–10k. ",
    "Protein mostly on target; weekends slipped.",
    "Next month: lights out by 11, same calories.",
  ].join("\n");

  const notes = [
    { key: "same-day-1", date: addDays(monday(-1), 1), body: "Weighed after coffee, not before." },
    { key: "same-day-2", date: addDays(monday(-1), 1), body: "Second note the same day, written later." },
    { key: "repeat", date: repeatDay, body: "Felt flat, poor sleep" },
    { key: "long", date: addDays(monday(-8), 4), body: LONG },
    { key: "standalone-in-week", date: addDays(monday(-9), 3), body: "No scale today, gym closed." },
    { key: "missing-week", date: addDays(monday(-7), 2), body: "Sick all week, didn't weigh in." },
    { key: "in-gap", date: addDays(monday(-44), 4), body: "Halfway through the trip. Eating out every night." },
    { key: "old", date: addDays(monday(-100), 1), body: "Started tracking properly this week." },
    { key: "phase-start", date: phases[3].start, body: "New cut starts today." },
    { key: "today", date: today, body: "Feeling better, back to normal food." },
  ];
  return { weighIns, notes, phases, breaks };
}

/** The 4am rule on a wall clock: before 04:00 counts for the calendar day before. */
export const logicalDateOf = ({ day, time }) => (time < "04:00" ? addDays(day, -1) : day);

/** America/Chicago's (US) daylight-saving Sundays from `from` through `to`: second Sunday of March, first of November. */
export function dstSundays(from, to) {
  const out = [];
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
    const nth = (month, n) => {
      const first = `${y}-${month}-01`;
      return addDays(first, 6 - daysBetween(weekStart(first), first) + 7 * (n - 1));
    };
    for (const s of [{ date: nth("03", 2), kind: "spring" }, { date: nth("11", 1), kind: "fall" }]) {
      if (s.date >= from && s.date <= to) out.push(s);
    }
  }
  return out;
}

// A plausible weight on a date: a slow trend by phase plus deterministic day-to-day noise, in lb
// to one decimal.
function lbOn(date, start) {
  const t = daysBetween(start, date);
  const trend = t < 230 ? 192 - (12 * t) / 230 : t < 370 ? 180 : t < 580 ? 180 + (8 * (t - 370)) / 210 : 188 - (6 * (t - 580)) / 220;
  let h = 0;
  for (const c of date) h = (h * 31 + c.charCodeAt(0)) % 1000003;
  return Math.round((trend + ((h % 17) - 8) / 10) * 10) / 10;
}
