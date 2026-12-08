// The Claude connector's overview reads (spec: tmp/builders/connector-spec-v2.md, slice 1b):
// week_overview, period_overview, and the drill-downs day_rows and lift_history.
//
// Every figure (averages, totals, counts, best sets, estimated 1RMs, changes from last
// week) is computed by the database functions in
// supabase/migrations/20261130160100_connector_overviews.sql; this file only checks the
// inputs and lays out what the database returned. The owner's own words (weight notes,
// breaks, a season's plan and updates) are read as stored and passed on verbatim.
//
// Never read here: journals (notes other than kind 'weight'), Future letters, or any
// Finances data. Spending is the manual spending table only. No advice, scores or verdicts.

import { addDays, daysBetween, fmtDay } from "@/lib/date";
import { setText } from "@/lib/liftoff";
import { seasonSpan } from "@/lib/seasons";
import { ownerToday, realDate } from "./food";
import type { ConnectorDb, ConnectorTool, ToolOutcome } from "./types";

// ---- Small helpers -----------------------------------------------------------------------

type J = Record<string, unknown>;

const NONE = "no entries";
const refused = (reason: string, code: string): ToolOutcome => ({ status: "refused", reason, code });
const ask = (question: string, options?: string[]): ToolOutcome => (options ? { status: "needs_input", question, options } : { status: "needs_input", question });
const dbError = (what: string) => refused(`Couldn't read ${what} from TALOS.`, "db_error");

const num = (v: unknown): number | null => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const list = (v: unknown): J[] => (Array.isArray(v) ? (v as J[]) : []);
/** One decimal at most: 180 -> "180", 180.25 -> "180.3". */
const d1 = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const cal = (n: number) => Math.round(n).toLocaleString("en-US");
const money = (n: number) => `$${n.toFixed(2)}`;
const signed = (n: number, f: (x: number) => string = d1) => `${n > 0 ? "+" : n < 0 ? "-" : "±"}${f(Math.abs(n))}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The longest range a read takes: ten years. */
const MAX_DAYS = 3653;

/**
 * A date argument: null when left out, the date when it's a real YYYY-MM-DD, or a refusal.
 */
function dateArg(v: unknown, name: string): string | null | ToolOutcome {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string" || !realDate(v)) return refused(`${name} must be a real date as YYYY-MM-DD.`, "bad_input");
  return v;
}
const isOutcome = (v: unknown): v is ToolOutcome => typeof v === "object" && v !== null && "status" in v;

/** "135 × 8" (or "BW × 12") for the best set the database picked; null when the lift has no set with reps. */
function bestSet(weight: unknown, reps: unknown): string | null {
  const r = num(reps);
  if (r == null || r <= 0) return null;
  return setText({ weight: num(weight), reps: r, distance: null, seconds: null });
}

// ---- week_overview -----------------------------------------------------------------------

/** One week's sections as Claude sees them: an empty one says "no entries", never a zero. */
function weekSections(w: J) {
  const days = num(w.days) ?? 7;
  const weight = w.weight as J | null;
  const food = w.nutrition as J | null;
  const gym = w.gym as J | null;
  const lc = w.leetcode as J | null;
  const spend = w.spending as J | null;
  const listOr = (v: unknown) => (list(v).length ? list(v) : NONE);
  return {
    from: String(w.from),
    to: String(w.to),
    weight: weight
      ? { entries: num(weight.entries), avg_lb: num(weight.avg_lb), low_lb: num(weight.low_lb), high_lb: num(weight.high_lb) }
      : NONE,
    nutrition: food
      ? {
        days_logged: `${num(food.days_logged)} of ${days}`,
        avg_calories: num(food.avg_calories),
        avg_protein_g: num(food.avg_protein_g),
        entries: num(food.entries),
        estimates: num(food.estimates) ? num(food.estimates) : "none",
        saved_targets: list(food.targets).map((t) => ({ calories: num(t.calories), protein_g: num(t.protein_g), days: num(t.days) })),
      }
      : NONE,
    gym: gym ? { workouts: num(gym.workouts), days_trained: `${num(gym.days_trained)} of ${days}`, sets: num(gym.sets) } : NONE,
    recruiting: {
      applications_by_applied_date: listOr(w.applications_sent),
      status_changes: listOr(w.status_changes),
      callbacks: listOr(w.callbacks),
    },
    leetcode: lc
      ? { attempts: num(lc.attempts), problems: num(lc.problems), days: num(lc.days), results: lc.results ?? {}, problems_logged: list(lc.list) }
      : NONE,
    spending: spend
      ? {
        total: num(spend.total),
        entries: num(spend.entries),
        by_category: list(spend.by_category).map((c) => ({ category: c.category, amount: num(c.amount) })),
      }
      : NONE,
  };
}

/** A lift's week: its best set and estimated 1RM (or most reps, for bodyweight work). */
function liftWeek(v: unknown, bodyweight: boolean) {
  if (!v || typeof v !== "object") return NONE;
  const w = v as J;
  const out: J = { best_set: bestSet(w.best_weight, w.best_reps) ?? "no sets with reps", sets: num(w.sets), sessions: num(w.sessions) };
  if (bodyweight) out.most_reps = num(w.max_reps);
  else out.e1rm = num(w.e1rm);
  return out;
}

function weekLine(label: string, cur: string, prev: string) {
  return `${label}: ${cur}; previous week ${prev}.`;
}

function weightText(s: ReturnType<typeof weekSections>["weight"]) {
  return typeof s === "string" ? NONE : `${d1(s.avg_lb!)} lb average from ${plural(s.entries!, "entry", "entries")}`;
}
function foodText(s: ReturnType<typeof weekSections>["nutrition"]) {
  return typeof s === "string" ? NONE : `${s.days_logged} days logged, ${cal(s.avg_calories!)} cal and ${d1(s.avg_protein_g!)} g protein a day on average`;
}
function gymText(s: ReturnType<typeof weekSections>["gym"]) {
  return typeof s === "string" ? NONE : `${plural(s.workouts!, "workout")}, ${s.days_trained} days trained`;
}
function lcText(s: ReturnType<typeof weekSections>["leetcode"]) {
  return typeof s === "string" ? NONE : `${plural(s.attempts!, "attempt")} on ${plural(s.problems!, "problem")}`;
}
/** Applications sent, counted by the database (applications_sent_count). */
function sentText(w: unknown) {
  const n = num((w as J | null)?.applications_sent_count);
  return n ? String(n) : NONE;
}
function spendText(s: ReturnType<typeof weekSections>["spending"]) {
  return typeof s === "string" ? NONE : `${money(s.total!)} across ${plural(s.entries!, "entry", "entries")}`;
}

const weekOverview: ConnectorTool = {
  name: "week_overview",
  title: "Week overview",
  description:
    "A week in TALOS next to the week before it, every figure computed by the database: weight (entries, average, change), " +
    "nutrition (days logged, average calories and protein, the owner's saved targets, estimates), gym (workouts, days trained, " +
    "each lift's best set and estimated 1RM against last week), recruiting (applications by their recorded applied date, status changes, callbacks, the " +
    "to-apply count, reminders coming up), LeetCode, and manually logged spending. A week is the 7 logical days ending on week_of " +
    "(days start at 4am), the same week as the weekly email; it defaults to the week ending today. A section with nothing says " +
    "\"no entries\". Describe and compare the numbers as given; don't compute your own averages, rate the week, or give advice.",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      week_of: { type: "string", description: "YYYY-MM-DD: the last day of the week. Leave out for the week ending today." },
    },
  },

  async run(db, input, ctx) {
    const given = dateArg(input.week_of, "week_of");
    if (isOutcome(given)) return given;
    const today = await ownerToday(db, ctx.now);
    if (!today) return refused("Couldn't read the owner's timezone from TALOS settings.", "db_error");
    if (given && given > today) return refused(`week_of can't be after today (${today}).`, "bad_input");
    const end = given ?? today;

    const { data, error } = await db.rpc("connector_week_overview", { p_end: end, p_today: today });
    if (error || !data || typeof data !== "object") return dbError("the week");
    const o = data as J;
    const cur = weekSections((o.this_week ?? {}) as J);
    const prev = weekSections((o.previous_week ?? {}) as J);

    const ch = (o.change ?? {}) as J;
    const change: J = {};
    if (num(ch.weight_avg_lb) != null) change.weight_avg_lb = num(ch.weight_avg_lb);
    if (num(ch.avg_calories) != null) change.avg_calories = num(ch.avg_calories);
    if (num(ch.avg_protein_g) != null) change.avg_protein_g = num(ch.avg_protein_g);

    const lifts = list(o.lifts).map((l) => {
      const bw = l.bodyweight === true;
      const out: J = {
        exercise: l.exercise,
        measure: bw ? "most reps in a set (bodyweight)" : "estimated 1RM, lb",
        this_week: liftWeek(l.this_week, bw),
        previous_week: liftWeek(l.previous_week, bw),
      };
      if (num(l.change) != null) out.change = num(l.change);
      return out;
    });

    const toApply = num(o.to_apply);
    const reminders = list(o.reminders_coming_up);

    const lines = [
      `Week ${fmtDay(cur.from)} to ${fmtDay(cur.to)}; previous week ${fmtDay(prev.from)} to ${fmtDay(prev.to)}.`,
      weekLine("Weight", weightText(cur.weight), weightText(prev.weight)) +
        (change.weight_avg_lb != null ? ` Change: ${signed(change.weight_avg_lb as number)} lb.` : ""),
      weekLine("Nutrition", foodText(cur.nutrition), foodText(prev.nutrition)),
      weekLine("Gym", gymText(cur.gym), gymText(prev.gym)),
      weekLine("Applications by applied date", sentText(o.this_week), sentText(o.previous_week)),
      weekLine("LeetCode", lcText(cur.leetcode), lcText(prev.leetcode)),
      weekLine("Spending", spendText(cur.spending), spendText(prev.spending)),
    ];

    return {
      status: "ok",
      data: {
        week: { from: cur.from, to: cur.to },
        previous_week_dates: { from: prev.from, to: prev.to },
        this_week: cur,
        previous_week: prev,
        change: Object.keys(change).length ? change : "no figure in both weeks",
        lifts: lifts.length ? lifts : NONE,
        open_now: {
          to_apply: toApply ? toApply : NONE,
          reminders_coming_up: reminders.length ? reminders : NONE,
          note: `Current, not by week: the to-apply list today, and open reminders due ${fmtDay(today)} to ${fmtDay(addDays(today, 7))}.`,
        },
        summary: lines.join(" "),
      },
    };
  },
};

// ---- period_overview ---------------------------------------------------------------------

const SECTIONS = ["weight", "nutrition", "gym", "weight_notes", "breaks", "season"] as const;
type Section = (typeof SECTIONS)[number];
/** The most weekly rows a period gets; longer periods get monthly rows. */
const MAX_WEEKS = 52;

interface SeasonRow { id: string; name: string; plan: string; starts_on?: string | null; ends_on?: string | null }

const periodOverview: ConnectorTool = {
  name: "period_overview",
  title: "Period overview",
  description:
    "A stretch of time in TALOS, such as a cut or a season, one row per week, every figure computed by the database: average weight " +
    "and days weighed, average calories and protein and days logged (\"5 of 7\"), workouts, and the best estimated 1RM each week for " +
    "the lifts trained most. Longer than 52 weeks, the rows are monthly and the result says so. Also the owner's own words, verbatim: " +
    "weight notes, the breaks marked on the weight chart, and, for a season, its plan and dated updates and reviews. " +
    "Give start and end, or a season (season_id, or season_name as the owner calls it): a season runs from its saved start and end " +
    "dates, or where one isn't saved, from its first dated update or to its last; start or end, when given, wins. include leaves sections out. Describe and compare the numbers as given; don't compute " +
    "your own averages, rate the period, or give advice.",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      start: { type: "string", description: "YYYY-MM-DD, the first day." },
      end: { type: "string", description: "YYYY-MM-DD, the last day." },
      season_id: { type: "string", description: "A season's id, from an option this tool returned." },
      season_name: { type: "string", description: "A season's name as the owner wrote it." },
      include: {
        type: "array",
        items: { type: "string", enum: [...SECTIONS] },
        description: "The sections to return; leave out for all of them.",
      },
    },
  },

  async run(db, input, ctx) {
    const s = dateArg(input.start, "start");
    if (isOutcome(s)) return s;
    const e = dateArg(input.end, "end");
    if (isOutcome(e)) return e;

    let include: Set<Section> = new Set(SECTIONS);
    if (input.include !== undefined && input.include !== null) {
      if (!Array.isArray(input.include) || !input.include.every((x) => (SECTIONS as readonly unknown[]).includes(x))) {
        return refused(`include must be a list of: ${SECTIONS.join(", ")}.`, "bad_input");
      }
      include = new Set(input.include as Section[]);
    }

    const seasonId = typeof input.season_id === "string" && input.season_id.trim() ? input.season_id.trim() : null;
    const seasonName = typeof input.season_name === "string" && input.season_name.trim() ? input.season_name.trim() : null;

    // A named season: its plan and notes, and (unless given) its dates.
    let season: SeasonRow | null = null;
    let seasonNotes: J[] = [];
    if (seasonId || seasonName) {
      const all = await db.from("seasons").select("id, name, plan, starts_on, ends_on").is("deleted_at", null).order("position", { ascending: false });
      if (all.error || !all.data) return dbError("seasons");
      const rows = all.data as SeasonRow[];
      const options = rows.map((r) => `${r.name} [season_id ${r.id}]`);
      const found = seasonId
        ? rows.filter((r) => r.id === seasonId)
        : rows.filter((r) => r.name.trim().toLowerCase() === seasonName!.toLowerCase());
      if (found.length !== 1) {
        if (!rows.length) return refused("No seasons are saved in TALOS.", "not_found");
        const what = seasonId ? "No season has that season_id" : `No season is named "${seasonName}"`;
        return ask(`${what}. Which season?`, options);
      }
      season = found[0];
      const notes = await db.from("season_notes").select("noted_on, label, body, position", { count: "exact" })
        .eq("season_id", season.id).is("deleted_at", null).order("position");
      if (notes.error || !notes.data) return dbError("the season's notes");
      // Never a silent cut: every note must have come back.
      if ((notes.count ?? notes.data.length) > notes.data.length) {
        return refused(`${season.name} has more updates than one read returns, so they can't all be shown.`, "too_many_rows");
      }
      seasonNotes = notes.data as J[];
    }

    let start = s, end = e;
    if (season && (!start || !end)) {
      const dated = seasonNotes.map((n) => n.noted_on).filter((d): d is string => typeof d === "string");
      const span = seasonSpan({ startsOn: season.starts_on ?? null, endsOn: season.ends_on ?? null }, dated);
      start ??= span.start;
      end ??= span.end;
      if (!start || !end) {
        return ask(`${season.name} has no saved ${!start && !end ? "dates" : !start ? "start date" : "end date"} and no dated updates to go by. What are its start and end dates?`);
      }
    }
    if (!start || !end) return ask("Which dates? Give a start and an end, or a season.");
    if (start > end) return refused("start must be on or before end.", "bad_input");
    const days = daysBetween(start, end) + 1;
    if (days > MAX_DAYS) return refused("A period can be at most ten years.", "bad_input");

    const today = await ownerToday(db, ctx.now);
    if (!today) return refused("Couldn't read the owner's timezone from TALOS settings.", "db_error");

    const monthly = Math.ceil(days / 7) > MAX_WEEKS;
    const wantFigures = include.has("weight") || include.has("nutrition") || include.has("gym");

    const wantWords = include.has("weight_notes") || include.has("breaks");

    const [fig, words] = await Promise.all([
      wantFigures ? db.rpc("connector_period", { p_from: start, p_to: end, p_monthly: monthly, p_top: 5 }) : Promise.resolve(null),
      // The owner's words in one value, so no row cap cuts them. Weight notes only: the
      // notes table also holds journals, which the database function never returns.
      wantWords ? db.rpc("connector_period_words", { p_from: start, p_to: end }) : Promise.resolve(null),
    ]);
    if (fig?.error || words?.error) return dbError("the period");
    if (fig && (!fig.data || typeof fig.data !== "object")) return dbError("the period");
    if (words && (!words.data || typeof words.data !== "object")) return dbError("the period");

    const data: J = { from: start, to: end, days };
    if (season) {
      data.dates_from = s && e
        ? "start and end as given"
        : "the season's saved dates where set, else its dated updates (first to last), unless start or end was given";
    }
    if (end > today) data.note_on_dates = `The period runs past today (${today}); days after today have no entries yet.`;

    if (fig) {
      const f = fig.data as J;
      data.rows_are = monthly
        ? `monthly: the period is longer than ${MAX_WEEKS} weeks, so each row is a calendar month (the first and last cut to the period)`
        : "weekly: 7-day blocks from the start date (the last may be shorter)";
      const top = list(f.top_lifts);
      if (include.has("gym")) {
        data.lifts_shown = top.length
          ? top.map((t) => ({ exercise: t.exercise, sessions: num(t.sessions), measure: t.bodyweight === true ? "most reps in a set (bodyweight)" : "estimated 1RM, lb" }))
          : NONE;
      }
      data.rows = list(f.rows).map((r) => {
        const rd = num(r.days)!;
        const row: J = { from: r.from, to: r.to };
        if (include.has("weight")) {
          row.weight = num(r.weight_days) ? { days_weighed: `${num(r.weight_days)} of ${rd}`, avg_lb: num(r.avg_weight_lb) } : NONE;
        }
        if (include.has("nutrition")) {
          row.nutrition = num(r.food_days)
            ? { days_logged: `${num(r.food_days)} of ${rd}`, avg_calories: num(r.avg_calories), avg_protein_g: num(r.avg_protein_g) }
            : NONE;
        }
        if (include.has("gym")) {
          row.workouts = num(r.workouts) ? num(r.workouts) : NONE;
          const lifts = list(r.lifts).map((l) => {
            const out: J = { exercise: l.exercise, best_set: bestSet(l.best_weight, l.best_reps) ?? "no sets with reps" };
            if (l.bodyweight === true) out.most_reps = num(l.max_reps);
            else out.e1rm = num(l.e1rm);
            return out;
          });
          row.lifts = lifts.length ? lifts : NONE;
        }
        return row;
      });
    }

    if (words) {
      const w = words.data as J;
      if (include.has("weight_notes")) {
        const out = list(w.weight_notes).map((n) => ({
          date: n.date, text: n.text, from: num(n.weight_lb) == null ? "weight log note" : `note on the ${d1(num(n.weight_lb)!)} lb entry`,
        }));
        data.weight_notes = out.length ? out : "none saved";
      }
      if (include.has("breaks")) {
        const out = list(w.breaks).map((b) => ({ label: b.label, start: b.start, end: b.end ?? "open" }));
        data.breaks = out.length ? out : "none saved";
      }
    }
    if (season && include.has("season")) {
      data.season = {
        id: season.id,
        name: season.name,
        plan: season.plan.trim() ? season.plan : "none saved",
        updates: seasonNotes.length ? seasonNotes.map((n) => ({ date: n.noted_on ?? "undated", label: n.label ?? null, body: n.body })) : "none saved",
      };
    }

    const summary = [
      `${season ? `${season.name}: ` : ""}${start} to ${end} (${plural(days, "day")}).`,
      fig ? `${plural(list(data.rows).length, monthly ? "monthly row" : "weekly row")}${monthly ? `, monthly because the period is longer than ${MAX_WEEKS} weeks` : ""}.` : "",
    ].filter(Boolean).join(" ");
    data.summary = summary;
    return { status: "ok", data };
  },
};

// ---- Drill-down reads --------------------------------------------------------------------

/** day_rows: days per page. */
export const DAY_PAGE = 31;
/** lift_history: sessions per page. */
export const LIFT_PAGE = 25;

const dayRows: ConnectorTool = {
  name: "day_rows",
  title: "Daily weight and food rows",
  description:
    "The daily rows behind the overviews, from `from` to `to`: each day's weight entry (and its note) and every food entry, with the " +
    "day's totals summed by the database. 31 days per call: when the range is longer, the result says how many days it shows and gives " +
    "next_page_token; call again with the same from and to and that page_token for the next days. A day with nothing says \"no entries\".",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["from", "to"],
    properties: {
      from: { type: "string", description: "YYYY-MM-DD, the first day." },
      to: { type: "string", description: "YYYY-MM-DD, the last day." },
      page_token: { type: "string", description: "next_page_token from the previous call, to get the next days." },
    },
  },

  async run(db, input) {
    const from = dateArg(input.from, "from");
    if (isOutcome(from)) return from;
    const to = dateArg(input.to, "to");
    if (isOutcome(to)) return to;
    if (!from || !to) return refused("from and to are required, as YYYY-MM-DD.", "bad_input");
    if (from > to) return refused("from must be on or before to.", "bad_input");
    const total = daysBetween(from, to) + 1;
    if (total > MAX_DAYS) return refused("A range can be at most ten years.", "bad_input");

    let pageFrom = from;
    if (input.page_token !== undefined && input.page_token !== null) {
      const t = input.page_token;
      if (typeof t !== "string" || !realDate(t) || t <= from || t > to) {
        return refused("page_token doesn't belong to this from and to. Pass the next_page_token this tool returned, with the same from and to.", "bad_input");
      }
      pageFrom = t;
    }
    const pageTo = [addDays(pageFrom, DAY_PAGE - 1), to].sort()[0];

    const [weights, food, totals] = await Promise.all([
      db.from("weights").select("logical_date, weight_lb, note", { count: "exact" }).is("deleted_at", null)
        // Oldest entry first, so a day with two live weigh-ins (left by the old Undo) shows its
        // latest, the one the overview figures count (connector_daily_weights).
        .gte("logical_date", pageFrom).lte("logical_date", pageTo).order("created_at"),
      db.from("food_log").select("logical_date, description, calories, protein_g, is_estimate, calories_low, calories_high, protein_low, protein_high, created_at", { count: "exact" })
        .is("deleted_at", null).gte("logical_date", pageFrom).lte("logical_date", pageTo).order("logical_date").order("created_at"),
      db.from("daily_totals").select("logical_date, calories, protein_g, entries").gte("logical_date", pageFrom).lte("logical_date", pageTo),
    ]);
    if (weights.error || food.error || totals.error || !weights.data || !food.data || !totals.data) return dbError("the daily rows");
    // Never a silent cut: every row of the page must have come back.
    if ((weights.count ?? weights.data.length) > weights.data.length || (food.count ?? food.data.length) > food.data.length) {
      return refused("These days have more rows than one read returns. Ask for a shorter range.", "too_many_rows");
    }

    const wBy = new Map(weights.data.map((w) => [w.logical_date, w]));
    const tBy = new Map(totals.data.map((t) => [t.logical_date, t]));
    const fBy = new Map<string, J[]>();
    for (const f of food.data) {
      const entry: J = { description: f.description, calories: num(f.calories), protein_g: num(f.protein_g) };
      if (f.is_estimate) {
        entry.estimate = { calories_low: num(f.calories_low), calories_high: num(f.calories_high), protein_low: num(f.protein_low), protein_high: num(f.protein_high) };
      }
      fBy.set(f.logical_date, [...(fBy.get(f.logical_date) ?? []), entry]);
    }

    const days: J[] = [];
    for (let d = pageFrom; d <= pageTo; d = addDays(d, 1)) {
      const w = wBy.get(d);
      const t = tBy.get(d);
      const entries = fBy.get(d) ?? [];
      days.push({
        date: d,
        weight: w ? { lb: num(w.weight_lb), ...(w.note ? { note: w.note } : {}) } : NONE,
        food: entries.length
          ? { totals: t ? { calories: num(t.calories), protein_g: num(t.protein_g), entries: num(t.entries) } : null, entries }
          : NONE,
      });
    }

    const first = daysBetween(from, pageFrom) + 1;
    const last = daysBetween(from, pageTo) + 1;
    const more = pageTo < to;
    const showing = `showing ${days.length} of ${total} days (day ${first}${last !== first ? `–${last}` : ""}, ${pageFrom} to ${pageTo})${more ? ", more available" : ""}`;
    return {
      status: "ok",
      data: {
        from, to,
        page: { showing, days_shown: days.length, days_total: total, more_available: more, ...(more ? { next_page_token: addDays(pageTo, 1) } : {}) },
        days,
        summary: `${showing[0].toUpperCase()}${showing.slice(1)}.${more ? " Call again with next_page_token for the next days." : ""}`,
      },
    };
  },
};

const liftHistory: ConnectorTool = {
  name: "lift_history",
  title: "Lift history",
  description:
    "Every session of one lift from the owner's Liftoff imports, oldest day first: date, workout, each set, the best set and its estimated " +
    "1RM (weight × (1 + reps / 30), as the Lifts tab computes it; bodyweight lifts show the most reps instead). exercise is the lift's " +
    "name (ignoring case); from and to are optional. 25 sessions per call: when there are more, the result says how many it shows and " +
    "gives next_page_token; call again with the same exercise, from and to and that page_token.",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["exercise"],
    properties: {
      exercise: { type: "string", description: "The lift's name, e.g. Hack Squat." },
      from: { type: "string", description: "YYYY-MM-DD, the first day. Leave out for all history." },
      to: { type: "string", description: "YYYY-MM-DD, the last day. Leave out for all history." },
      page_token: { type: "string", description: "next_page_token from the previous call, to get the next sessions." },
    },
  },

  async run(db, input) {
    const exercise = typeof input.exercise === "string" ? input.exercise.trim() : "";
    if (!exercise) return ask("Which lift?");
    const from = dateArg(input.from, "from");
    if (isOutcome(from)) return from;
    const to = dateArg(input.to, "to");
    if (isOutcome(to)) return to;
    if (from && to && from > to) return refused("from must be on or before to.", "bad_input");

    // One rule for paging: the token names the last session shown and fingerprints every
    // session up to it ("date|key|started", key from the database's through_key). The next
    // page starts after that session, and only if the history up to it is exactly as it was
    // (the database's before_key matches); otherwise the caller starts again rather than
    // miss a session imported, replaced or removed behind the cursor.
    let after: { date: string; started: string; key: string } | null = null;
    if (input.page_token !== undefined && input.page_token !== null) {
      const t = input.page_token;
      const m = typeof t === "string" ? t.match(/^(\d{4}-\d{2}-\d{2})\|([0-9a-f]{32})\|(.+)$/s) : null;
      if (!m || !realDate(m[1])) {
        return refused("page_token isn't one this tool returned. Pass the next_page_token from the previous call.", "bad_input");
      }
      after = { date: m[1], key: m[2], started: m[3] };
    }

    const { data, error } = await db.rpc("connector_lift_sessions", {
      p_exercise: exercise, p_from: from as string, p_to: to as string,
      // null, never undefined: a key left out of the JSON wouldn't match the function's arguments.
      p_after_date: (after?.date ?? null) as string, p_after_started: (after?.started ?? null) as string, p_limit: LIFT_PAGE,
    });
    if (error || !data || typeof data !== "object") return dbError("that lift's sessions");
    const o = data as J;

    if (o.exercise == null) {
      const candidates = list(o.candidates).map(String);
      if (candidates.length) return ask(`No lift is named "${exercise}". Which one?`, candidates);
      return refused(`No lift named "${exercise}" is in TALOS's Liftoff imports.`, "not_found");
    }

    const bw = o.bodyweight === true;
    const total = num(o.total) ?? 0;
    const range = from || to ? ` ${from ? `from ${from}` : ""}${from && to ? " " : ""}${to ? `to ${to}` : ""}` : "";
    if (!total) {
      return { status: "ok", data: { exercise: o.exercise, sessions: NONE, summary: `${o.exercise}: no entries${range}.` } };
    }
    const before = num(o.shown_before) ?? 0;
    if (after && o.before_key !== after.key) {
      return refused(
        `${o.exercise}'s history changed since the last page (sessions were imported, replaced or removed before it). Start again without page_token.`,
        "history_changed",
      );
    }
    const raw = list(o.sessions);
    if (!raw.length) return refused("page_token is past the last session. Start again without it.", "bad_input");

    const sessions = raw.map((s) => {
      const out: J = {
        date: s.date,
        workout: s.workout,
        sets: list(s.set_list).map((x) => setText({ weight: num(x.weight), reps: num(x.reps), distance: num(x.distance), seconds: num(x.seconds) })),
        best_set: bestSet(s.best_weight, s.best_reps) ?? "no sets with reps",
      };
      if (bw) out.most_reps = num(s.max_reps);
      else out.e1rm = num(s.e1rm);
      return out;
    });
    const last = before + sessions.length;
    const more = last < total;
    const showing = `showing ${sessions.length} of ${total} sessions (${before + 1}–${last})${more ? ", more available" : ""}`;
    const tail = raw[raw.length - 1];
    return {
      status: "ok",
      data: {
        exercise: o.exercise,
        measure: bw ? "most reps in a set (bodyweight)" : "estimated 1RM, lb",
        page: { showing, sessions_shown: sessions.length, sessions_total: total, more_available: more, ...(more ? { next_page_token: `${tail.date}|${String(o.through_key)}|${tail.started}` } : {}) },
        sessions,
        summary: `${o.exercise}${range}: ${showing}.${more ? " Call again with next_page_token for the next sessions." : ""}`,
      },
    };
  },
};

export const overviewTools: ConnectorTool[] = [weekOverview, periodOverview, dayRows, liftHistory];
