// The demo account's data: about 90 days of a made-up person's life, ending `today`.
// Pure: no database, no clock. buildDemoData({ userId, today }) returns every row, in the
// order they must be inserted (parents before children, settings and phases before the
// food log, whose insert trigger stores each day's targets from them).
//
// The person: Jordan Ellis, a new-grad software engineer job hunting in Chicago, finishing
// a cut and moving to maintenance. Companies are invented.

import { createHash } from "node:crypto";
import { rng } from "./rng.mjs";

export const DEMO_DAYS = 90;
export const DEMO_TIMEZONE = "America/Chicago";

const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const dow = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const r1 = (n) => Math.round(n * 10) / 10;
const r2 = (n) => Math.round(n * 100) / 100;
// A wall-clock time on a logical day, as a timestamp. Central time, standard offset: an hour
// off in summer time moves nothing across the 4 AM line for the hours used here.
const at = (iso, hh, mm = 0) => `${iso}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00-06:00`;

const SPEND_CATEGORIES = [
  ["Food & drink", "food"], ["Groceries", "groceries"], ["Transport", "transport"], ["Shopping", "shopping"],
  ["Entertainment", "entertainment"], ["School", "school"], ["Health", "health"], ["Other", "other"], ["Rent", null], ["Travel", null],
];
const STATUSES = [["Applied", "applied"], ["OA Stage", "oa"], ["Interview", "interview"], ["Offer", "offer"], ["Rejected", "rejected"]];
const EXPERIENCE_CATEGORIES = [
  "Books", "Podcasts", "Movies & TV", "Music", "Restaurants & Dining", "Travel Experiences",
  "Physical Hobbies", "Wellness Routines", "Career Strategies", "Financial Vehicles",
];

// name, serving amount, unit, calories, protein, carbs, fat
const FOODS = [
  ["Greek yogurt", 170, "g", 100, 17, 6, 0],
  ["Rolled oats", 40, "g", 150, 5, 27, 3],
  ["Whey protein", 1, "scoop", 120, 24, 3, 1.5],
  ["Banana", 1, "medium", 105, 1.3, 27, 0.4],
  ["Chicken breast", 4, "oz", 187, 35, 0, 4],
  ["Jasmine rice", 1, "cup", 205, 4.3, 45, 0.4],
  ["Eggs", 1, "large", 72, 6.3, 0.4, 4.8],
  ["Sourdough toast", 1, "slice", 120, 4, 23, 1],
  ["Peanut butter", 2, "tbsp", 190, 7, 7, 16],
  ["Salmon fillet", 5, "oz", 290, 32, 0, 17],
  ["Broccoli", 1, "cup", 31, 2.5, 6, 0.3],
  ["Turkey wrap", 1, "wrap", 420, 32, 38, 14],
];
// name, [food index, servings], price
const MEALS = [
  ["Protein oats", [[1, 1.5], [2, 1], [3, 1]], null],
  ["Chicken rice bowl", [[4, 1.5], [5, 1], [10, 1]], null],
  ["Yogurt bowl", [[0, 1], [3, 1], [8, 0.5]], null],
  ["Salmon plate", [[9, 1], [5, 1], [10, 1]], null],
];
const TYPED = [
  "Turkey sandwich and an apple", "Burrito bowl, half rice", "Pasta with meat sauce", "Two eggs, toast, coffee",
  "Thai curry with rice", "Leftover chili", "Sushi rolls", "Protein bar", "Pizza, two slices", "Stir fry with tofu",
  "Grilled chicken salad", "Bagel with cream cheese", "Cottage cheese and berries", "Ramen", "Steak and potatoes",
];

const COMPANIES = [
  "Northwind Labs", "Brightpath Analytics", "Cobalt Systems", "Lumen Health", "Harborview Capital", "Tessellate",
  "Quillstone", "Pinecrest Robotics", "Meridian Data", "Fernway", "Orbital Commerce", "Kestrel AI", "Bluefin Logistics",
  "Ridgeline Software", "Cinder Games", "Vantage Cloud", "Halcyon Bio", "Sparrow Payments", "Granite Security",
  "Atlas Mobility", "Juniper Learning", "Clearwater Energy", "Nimbus Media", "Redwood Ledger", "Solace Insurance",
  "Trellis", "Waypoint Maps", "Copperline", "Evergreen Grid", "Lattice Works", "Driftwood Studio", "Summit Hire",
];
const TO_APPLY = [
  ["Foxglove", "Software Engineer, New Grad"], ["Silverleaf Bank", "Backend Engineer I"],
  ["Arcadia Transit", "Software Engineer"], ["Polar Analytics", "Data Engineer, Early Career"], ["Beacon Health", "Full Stack Engineer"],
];
const POSITIONS = [
  "Software Engineer, New Grad", "Software Engineer I", "Backend Engineer", "Full Stack Engineer",
  "Platform Engineer", "Data Engineer", "Software Engineer, Early Career",
];

// title, difficulty, topic
const PROBLEMS = [
  ["Two Sum", "Easy", "Arrays"], ["Valid Parentheses", "Easy", "Stack"], ["Merge Intervals", "Medium", "Intervals"],
  ["Group Anagrams", "Medium", "Hashing"], ["Top K Frequent Elements", "Medium", "Heap"], ["Product of Array Except Self", "Medium", "Arrays"],
  ["Longest Substring Without Repeating Characters", "Medium", "Sliding Window"], ["Number of Islands", "Medium", "Graphs"],
  ["Course Schedule", "Medium", "Graphs"], ["Coin Change", "Medium", "Dynamic Programming"], ["House Robber", "Medium", "Dynamic Programming"],
  ["Binary Tree Level Order Traversal", "Medium", "Trees"], ["Validate Binary Search Tree", "Medium", "Trees"],
  ["LRU Cache", "Medium", "Design"], ["Search in Rotated Sorted Array", "Medium", "Binary Search"], ["Kth Largest Element in an Array", "Medium", "Heap"],
  ["Word Search", "Medium", "Backtracking"], ["Combination Sum", "Medium", "Backtracking"], ["Rotting Oranges", "Medium", "Graphs"],
  ["Daily Temperatures", "Medium", "Stack"], ["Trapping Rain Water", "Hard", "Two Pointers"], ["Merge k Sorted Lists", "Hard", "Heap"],
  ["Minimum Window Substring", "Hard", "Sliding Window"], ["Best Time to Buy and Sell Stock", "Easy", "Arrays"], ["Climbing Stairs", "Easy", "Dynamic Programming"],
  ["Reverse Linked List", "Easy", "Linked List"], ["Linked List Cycle", "Easy", "Linked List"], ["Maximum Subarray", "Medium", "Arrays"],
  ["Longest Increasing Subsequence", "Medium", "Dynamic Programming"], ["Clone Graph", "Medium", "Graphs"],
];

// Exercise, starting weight (lb, null = bodyweight), lb added per progression step, reps range
const LIFTS = {
  Push: [["Incline Dumbbell Bench Press", 55, 5, [8, 10]], ["Dumbbell Shoulder Press", 40, 5, [8, 10]], ["Cable Fly", 30, 5, [10, 12]], ["Tricep Pushdown", 50, 5, [10, 12]], ["Dumbbell Lateral Raise", 15, 2.5, [12, 15]]],
  Pull: [["Lat Pulldown", 120, 10, [8, 10]], ["Chest Supported Dumbbell Row", 50, 5, [8, 10]], ["Seated Cable Row", 110, 10, [10, 12]], ["Hammer Curl", 30, 2.5, [8, 10]], ["Cable Reverse Fly", 20, 2.5, [12, 15]]],
  Legs: [["Hack Squat", 140, 10, [6, 8]], ["Lying Leg Curl", 80, 5, [10, 12]], ["Leg Extension", 100, 10, [10, 12]], ["Seated Calf Raise", 90, 10, [12, 15]], ["Cable Crunch", 70, 5, [12, 15]]],
};

// The Personal Journal: short, everyday entries.
const JOURNAL = [
  "Slow morning, good coffee, finally cleaned the apartment. Felt like a reset.",
  "Call with Mom tonight. She's planning the garden for spring already.",
  "Long walk along the lake after work. Cold but clear.",
  "Got through a tough mock interview. Rough start, strong finish.",
  "Cooked a big batch of chili for the week. Kitchen still smells great.",
  "Read for an hour instead of scrolling. Want more nights like this.",
  "Gym felt heavy today but I showed up. That counts.",
  "Game night with Priya and Marcus. Lost badly at Catan, laughed a lot.",
  "Rejection email this morning. Shook it off with a run.",
  "Tried the new ramen place on Clark. Worth the wait.",
  "Quiet Sunday. Meal prep, laundry, a podcast. Ready for the week.",
  "Helped a friend move. Sore arms, good day.",
  "Rainy day. Stayed in, made soup, called Grandpa.",
  "Interview went better than I expected. Trying not to get my hopes up.",
  "Hit a new best on incline bench. Small win, big grin.",
  "Volunteered at the food bank with the running club.",
  "Rewrote my resume summary. It reads like me now.",
  "Long FaceTime with my sister. She got into the program she wanted.",
  "Didn't sleep well. Kept the day simple and went to bed early.",
  "Made pancakes for the roommates. Small things.",
  "Finished the book. The ending got me.",
];
// The Work Journal: what got done on the job hunt and side project.
const WORK = [
  "Set up the job tracker and a target list of 40 companies. Resume v3 done.",
  "Two applications out. Rewrote the project bullets to lead with impact.",
  "Side project: added auth and deployed the API. Wrote a short README.",
  "Practiced system design: URL shortener. Need to get faster at estimates.",
  "Recruiter call went well. Prepped stories for the behavioral round.",
  "Finished the OA in 50 minutes, both problems passing.",
  "Side project: cut page load in half by caching the feed query.",
  "Side project: wrote tests for the sync job and found two bugs.",
  "Mock interview with Priya: graphs feel solid, DP still slow.",
  "Onsite prep: reviewed the company's engineering blog, wrote questions.",
  "Onsite done. The design round was the best one.",
  "Negotiation notes: asked for the start date in March, will hear back Friday.",
  "Weekly review: 6 applications, 9 problems, one interview. Good week.",
];
const REMINDERS = [
  // body, due offset (null = undated), done
  ["Renew renter's insurance", -3, false],
  ["Send thank-you notes after the onsite", -1, false],
  ["Book dentist cleaning", 1, false],
  ["Mock interview with Priya", 3, false],
  ["Look into a used bike for spring", null, false],
  ["Return the library books", null, false],
  ["Pay the electric bill", -12, true],
  ["Update LinkedIn headline", -20, true],
  ["Buy a birthday gift for Marcus", -30, true],
];

/**
 * Every demo row for `userId`, history ending `today` (a logical date, YYYY-MM-DD).
 * Returns { tables: [[table, rows]...], meta }, the tables in insert order. Each table's rows
 * share one set of keys, and every row carries user_id.
 */
export function buildDemoData({ userId, today, seed = 20261210 }) {
  if (!userId) throw new Error("buildDemoData needs a userId");
  const rand = rng(seed);
  // Drawn from the same stream as the values, so those stay the same for every user, but
  // mixed with the user id: two accounts seeded into one project can't collide on a key.
  const id = () => {
    const h = createHash("sha256").update(`${userId}:${rand.uuid()}`).digest("hex").slice(0, 32).split("");
    h[12] = "4";
    h[16] = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
    const x = h.join("");
    return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
  };
  const start = addDays(today, -(DEMO_DAYS - 1));
  const days = Array.from({ length: DEMO_DAYS }, (_, i) => addDays(start, i));
  const maintainFrom = addDays(today, -27);
  const tripStart = addDays(start, 38), tripEnd = addDays(start, 42);
  const onTrip = (d) => d >= tripStart && d <= tripEnd;
  const cut = { calories: 1900, protein: 170 }, maintain = { calories: 2350, protein: 160 };
  const targetFor = (d) => (d < maintainFrom ? cut : maintain);
  const tables = [];
  const put = (table, rows) => {
    tables.push([table, rows.map((r) => ({ user_id: userId, ...r }))]);
    return rows;
  };

  put("settings", [{
    id: 1, timezone: DEMO_TIMEZONE, calorie_target: maintain.calories, protein_target_g: maintain.protein,
    context_blurb: "Jordan, 23, new-grad software engineer in Chicago. Job hunting, lifting, running on weekends.",
    spending_since: start, spending_rolling_days: 30,
    // Tabs with no demo data, or (Learning, Behavioral Mocks) whose actions go through server
    // routes that refuse anyone but the owner until multi-user phase 2. Settings can bring them back.
    archived_tabs: ["content", "talos", "sysdesign", "aiassisted", "learning", "behavioral"],
  }]);
  put("spend_categories", SPEND_CATEGORIES.map(([name, key], i) => ({ id: id(), name, key, position: i + 1 })));
  put("application_statuses", STATUSES.map(([name, key], i) => ({ id: id(), name, key, position: i + 1 })));
  put("experience_categories", EXPERIENCE_CATEGORIES.map((name, i) => ({ id: id(), name, key: null, position: i + 1 })));

  // ---- Weight -----------------------------------------------------------------------------
  put("phases", [
    { id: id(), name: "Cut", start_date: start, end_date: addDays(maintainFrom, -1), description: "Lean out before the new year: about a pound a week.",
      calorie_target: cut.calories, protein_target_g: cut.protein, created_at: at(start, 8) },
    { id: id(), name: "Maintain", start_date: maintainFrom, end_date: null, description: "Hold around 174 and keep getting stronger.",
      calorie_target: maintain.calories, protein_target_g: maintain.protein, created_at: at(maintainFrom, 8) },
  ]);
  put("breaks", [{ id: id(), start_date: tripStart, end_date: tripEnd, label: "Trip to see family in Denver", created_at: at(tripEnd, 20) }]);

  const cutDays = DEMO_DAYS - 27;
  const weights = [];
  for (const [i, d] of days.entries()) {
    if (onTrip(d) || rand.chance(0.15)) continue;
    // A straight line down through the cut, flat after; the trip leaves a bump that fades.
    const trend = i < cutDays ? 182 - (8 * i) / (cutDays - 1) : 174 + 0.15 * Math.sin(i / 3);
    const sinceTrip = i - days.indexOf(tripEnd);
    const bump = sinceTrip > 0 && sinceTrip <= 7 ? 1.6 * (1 - sinceTrip / 8) : 0;
    weights.push({ id: id(), logical_date: d, weight_lb: r1(trend + bump + rand.noise(0.7)), note: null, created_at: at(d, 7, rand.int(0, 50)) });
  }
  weights.find((w) => w.logical_date > tripEnd).note = "Back from Denver, salty food";
  put("weights", weights);

  // ---- Nutrition --------------------------------------------------------------------------
  const foods = put("foods", FOODS.map(([name, amount, unit, cal, p, c, f]) => ({
    id: id(), name, aliases: [], serving_amount: amount, serving_unit: unit, calories: cal, protein_g: p, carbs_g: c, fat_g: f, source: "typed",
  })));
  const meals = MEALS.map(([name, items, price]) => {
    const sum = (k) => items.reduce((a, [fi, s]) => a + foods[fi][k] * s, 0);
    return { id: id(), name, aliases: [], calories: Math.round(sum("calories")), protein_g: r1(sum("protein_g")), carbs_g: r1(sum("carbs_g")),
      fat_g: r1(sum("fat_g")), portion_unit: "serving", price, items };
  });
  put("saved_meals", meals.map(({ items, ...m }) => m));
  put("saved_meal_items", meals.flatMap((m) => m.items.map(([fi, servings]) => ({ id: id(), saved_meal_id: m.id, food_id: foods[fi].id, servings }))));

  // A handful of days well off target, chosen once; the trip is over target too.
  const offTarget = new Set();
  while (offTarget.size < 6) {
    const d = days[rand.int(5, DEMO_DAYS - 3)];
    if (!onTrip(d)) offTarget.add(d);
  }
  const foodLog = [];
  const dayTotals = {};
  for (const d of days) {
    const t = targetFor(d);
    const factor = onTrip(d) ? rand.between(1.25, 1.45) : offTarget.has(d) ? rand.pick([rand.between(1.2, 1.35), rand.between(0.72, 0.8)]) : 1 + rand.noise(0.06);
    let calories = Math.round(t.calories * factor);
    let protein = r1(t.protein * (onTrip(d) ? rand.between(0.65, 0.85) : 1 + rand.noise(0.07)));
    // Today is half logged: breakfast and lunch so far.
    const partial = d === today;
    if (partial) {
      calories = Math.round(calories * 0.45);
      protein = r1(protein * 0.45);
    }
    const entries = [];
    if (!onTrip(d) && rand.chance(0.6)) {
      const m = rand.pick(meals);
      entries.push({ description: m.name, calories: m.calories, protein_g: m.protein_g, carbs_g: m.carbs_g, fat_g: m.fat_g, source: "saved_meal", saved_meal_name: m.name });
    }
    const n = partial ? 2 - entries.length : rand.int(2, 4) - entries.length;
    let calLeft = calories - entries.reduce((a, e) => a + e.calories, 0);
    let proLeft = protein - entries.reduce((a, e) => a + e.protein_g, 0);
    for (let k = 0; k < n; k++) {
      const last = k === n - 1;
      const cal = last ? calLeft : Math.round(calLeft * rand.between(0.3, 0.5));
      const pro = last ? proLeft : r1(proLeft * (cal / calLeft));
      entries.push({ description: rand.pick(TYPED), calories: Math.max(cal, 60), protein_g: Math.max(r1(pro), 2), carbs_g: r1(cal * 0.11), fat_g: r1(cal * 0.035),
        source: "typed", saved_meal_name: null });
      calLeft -= cal;
      proLeft -= pro;
    }
    const hours = [8, 12, 15, 19];
    entries.forEach((e, k) => foodLog.push({
      id: id(), logical_date: d, food_id: null, amount: null, unit: null, is_estimate: false, ...e,
      created_at: at(d, hours[Math.min(k + (4 - entries.length), 3)], rand.int(0, 55)),
    }));
    dayTotals[d] = { calories: entries.reduce((a, e) => a + e.calories, 0), protein: r1(entries.reduce((a, e) => a + e.protein_g, 0)) };
  }
  put("food_log", foodLog);

  // ---- Lifts and runs ---------------------------------------------------------------------
  const order = ["Push", "Pull", "Legs"];
  let next = 0;
  const liftLog = [];
  for (const [i, d] of days.entries()) {
    const wd = dow(d);
    // Monday, Wednesday, Friday, and most Saturdays; never on the trip or later today.
    if (onTrip(d) || d === today || !([1, 3, 5].includes(wd) || (wd === 6 && rand.chance(0.6)))) continue;
    if (rand.chance(0.08)) continue;
    const split = order[next++ % 3];
    const hh = rand.int(17, 19), mm = rand.int(0, 59), ss = rand.int(0, 59);
    const started = `${d} ${hh}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
    const duration = rand.chance(0.5) ? `1h ${rand.int(0, 20)}m` : `${rand.int(45, 59)}m`;
    let setOrder = 0;
    for (const [name, base, step, [lo, hi]] of LIFTS[split].slice(0, rand.chance(0.7) ? 5 : 4)) {
      // One step heavier every three weeks or so, held through the end of the cut.
      const steps = Math.floor(i / 20);
      for (let s = 0; s < 3; s++) {
        liftLog.push({ id: id(), logical_date: d, started, duration, workout_name: split, exercise: name, set_order: setOrder++,
          weight: base + steps * step, reps: Math.max(lo - 1, hi - s - rand.int(0, 1)), distance: null, seconds: null,
          rpe: s === 2 ? rand.pick([8, 8.5, 9]) : null, notes: null });
      }
    }
  }
  liftLog.findLast((s) => s.exercise === "Incline Dumbbell Bench Press").notes = "New best, felt smooth";
  put("workout_log", liftLog);

  const lastWeight = (d) => weights.filter((w) => w.logical_date <= d).at(-1)?.weight_lb ?? 182;
  put("runs", days.filter((d) => dow(d) === 0 && !onTrip(d) && d !== today).map((d, k) => {
    const mi = r2(rand.between(2.6, 4.2) + k * 0.05);
    const lb = lastWeight(d);
    return { id: id(), logical_date: d, distance_mi: mi, duration_sec: Math.round(mi * rand.between(540, 600)), calories_est: Math.round(0.63 * lb * mi),
      weight_lb_used: lb, note: k % 4 === 1 ? "Lakefront path" : null, created_at: at(d, 9, rand.int(0, 50)) };
  }));

  // In-app workout plans, so the Workout screen has something to start.
  const exercises = put("exercises", order.flatMap((s) => LIFTS[s].map(([name]) => ({ id: id(), name, aliases: [] }))));
  const plans = put("plans", order.map((name) => ({ id: id(), name })));
  put("plan_exercises", plans.flatMap((p) => LIFTS[p.name].map(([name], k) => ({
    id: id(), plan_id: p.id, exercise_id: exercises.find((e) => e.name === name).id, position: k + 1,
  }))));

  // ---- Recruiting -------------------------------------------------------------------------
  const apps = COMPANIES.map((company, k) => {
    const applied = days[Math.min(DEMO_DAYS - 2, Math.floor((k * (DEMO_DAYS - 4)) / COMPANIES.length) + rand.int(0, 2))];
    return { id: id(), company, position: rand.pick(POSITIONS), applied_date: applied, status: "Applied",
      resume_name: rand.pick(["Resume - SWE", "Resume - Backend", "Resume - Data"]), job_description: null, posting_url: null, created_at: at(applied, 21, rand.int(0, 50)) };
  });
  // Later stages go to earlier applications: they've had time to move.
  const byAge = [...apps].sort((a, b) => a.applied_date.localeCompare(b.applied_date));
  const stages = ["Offer", ...Array(4).fill("Interview"), ...Array(5).fill("OA Stage")];
  const rejected = new Set(byAge.slice(0, 22).filter((_, k) => k % 2 === 1).slice(0, 9));
  let si = 0;
  for (const a of byAge.slice(0, 22)) {
    if (rejected.has(a)) a.status = "Rejected";
    else if (si < stages.length) a.status = stages[si++];
  }
  put("applications", apps);

  const callbacks = [];
  const updates = [];
  for (const a of apps.filter((x) => x.status !== "Applied")) {
    const oaDate = addDays(a.applied_date, rand.int(4, 9));
    if (oaDate > today) continue;
    if (a.status !== "Rejected" || rand.chance(0.4)) {
      callbacks.push({ id: id(), application_id: a.id, company: a.company, kind: "OA", logical_date: oaDate,
        outcome: a.status === "OA Stage" ? null : a.status === "Rejected" ? "Rejected" : "Passed",
        score: rand.pick(["2/2", "3/4", "4/4", "2/3"]), debrief: null, created_at: at(oaDate, 20) });
    }
    if (a.status === "Interview" || a.status === "Offer") {
      const recruiter = addDays(oaDate, rand.int(3, 6));
      const iv = addDays(recruiter, rand.int(4, 8));
      callbacks.push({ id: id(), application_id: a.id, company: a.company, kind: "Recruiter", logical_date: recruiter, outcome: "Passed", score: null,
        debrief: "Friendly call. Team does backend services; next step is a technical round.", created_at: at(recruiter, 13) });
      if (iv <= today) {
        const cb = { id: id(), application_id: a.id, company: a.company, kind: "Interview", logical_date: iv, outcome: a.status === "Offer" ? "Passed" : null,
          score: null, debrief: "Two rounds: a graph problem and a design chat about a rate limiter. Explained tradeoffs clearly.", created_at: at(iv, 17) };
        callbacks.push(cb);
        updates.push({ id: id(), callback_id: cb.id, parent_id: null, body: "Sent a thank-you note to the interviewers.", edited_at: null, created_at: at(iv, 19) });
      }
    }
  }
  put("callbacks", callbacks);
  put("callback_updates", updates);
  put("application_reminders", TO_APPLY.map(([company, position], k) => {
    const noted = addDays(today, -1 - k * 3);
    return { id: id(), company, position, noted_date: noted, application_id: null, job_description: null, posting_url: null, created_at: at(noted, 12) };
  }));

  const lcDays = days.filter((d, i) => i > 10 && d !== today && rand.chance(0.45));
  const lc = lcDays.map((d, k) => {
    const [title, difficulty, topic] = PROBLEMS[k % PROBLEMS.length];
    const result = difficulty === "Hard" ? rand.pick(["failed", "suboptimal", "solved"]) : rand.pick(["optimal", "optimal", "solved", "suboptimal"]);
    return { id: id(), logical_date: d, catalog_id: null, title, difficulty, topic, minutes: rand.int(15, difficulty === "Hard" ? 60 : 40), result,
      hints: result === "failed" ? "Looked at the approach" : null, notes: null, redo: result === "failed" || (result === "suboptimal" && rand.chance(0.6)),
      inferred: false, created_at: at(d, 21, rand.int(0, 50)) };
  });
  put("leetcode_log", lc);

  // ---- Reminders, notes, long term --------------------------------------------------------
  put("reminders", REMINDERS.map(([body, due, done], k) => {
    const noted = addDays(today, due === null ? -4 - k : Math.min(due, 0) - 5);
    return { id: id(), body, noted_date: noted, due_date: due === null ? null : addDays(today, due), surface_date: null,
      done_at: done ? at(addDays(today, due), 18) : null, created_at: at(noted, 10) };
  }));
  const journalDays = days.filter((d, i) => i % 4 === 1 || d === addDays(tripEnd, 1));
  const workDays = days.filter((d, i) => i % 7 === 3);
  put("notes", [
    ...journalDays.map((d, k) => ({ id: id(), kind: "personal", logical_date: d, body: d === addDays(tripEnd, 1) ? "Back from Denver. Tired but really glad I went." : JOURNAL[k % JOURNAL.length], done_at: null, created_at: at(d, 22) })),
    ...workDays.map((d, k) => ({ id: id(), kind: "journal", logical_date: d, body: WORK[k % WORK.length], done_at: null, created_at: at(d, 18, 30) })),
  ]);
  const seasonStart = addDays(today, -40);
  const season = put("seasons", [{
    id: id(), name: "Winter build", position: 1, starts_on: seasonStart, ends_on: addDays(today, 80),
    plan: "1. Sign a full-time offer before March\n2. Finish the cut and hold 172-176 lb while getting stronger\n3. 150 LeetCode problems, mediums in under 30 minutes",
  }])[0];
  put("season_notes", [
    { id: id(), season_id: season.id, noted_on: addDays(today, -21), label: "Update", position: 1,
      body: "Cut is done, down 8 lb. First onsite scheduled. LeetCode streak holding." },
    { id: id(), season_id: season.id, noted_on: addDays(today, -3), label: "Update", position: 2,
      body: "First offer in hand; still interviewing to compare. Maintenance feels easy." },
  ]);
  put("life_experiences", [
    ["Atomic Habits", "Books", "Priya", "completed", 4, "Small systems beat big goals."],
    ["The Lakefront Trail at sunrise", "Physical Hobbies", null, "completed", 5, null],
    ["A podcast on career negotiation", "Career Strategies", "Running club", "pending", null, null],
    ["Index funds, the boring way", "Financial Vehicles", "Dad", "pending", null, null],
    ["Ramen on Clark Street", "Restaurants & Dining", "Marcus", "completed", 5, "Get the spicy miso."],
  ].map(([title, category, recommended_by, status, rating, note], k) => ({
    id: id(), title, category, recommended_by, status, rating, note,
    completed_at: status === "completed" ? at(addDays(today, -50 + k * 10), 20) : null,
  })));

  // ---- Spending ---------------------------------------------------------------------------
  const spend = [];
  const s = (d, amount, what, category, note = null) => spend.push({ id: id(), logical_date: d, amount: r2(amount), what, category, note, created_at: at(d, 18, rand.int(0, 50)) });
  for (const d of days) {
    const wd = dow(d);
    if (d.endsWith("-01")) s(d, 1450, "Rent", "Rent");
    if (d.endsWith("-15")) s(d, rand.between(48, 72), "Electric and internet", "Other");
    if (onTrip(d)) {
      if (d === tripStart) s(d, 238.4, "Flights to Denver", "Travel");
      s(d, rand.between(25, 60), "Meals out", "Food & drink");
      continue;
    }
    if (wd === 0 || wd === 3) s(d, rand.between(45, 95), "Groceries", "Groceries");
    if (rand.chance(0.35)) s(d, rand.between(4.5, 6.5), "Coffee", "Food & drink");
    if ([5, 6].includes(wd) && rand.chance(0.6)) s(d, rand.between(18, 48), rand.pick(["Dinner with friends", "Takeout", "Brunch"]), "Food & drink");
    if (wd === 1) s(d, 2.9 * rand.int(4, 8), "Transit fares", "Transport");
    if (rand.chance(0.05)) s(d, rand.between(20, 75), rand.pick(["Running shoes", "Winter gloves", "Desk lamp", "Books"]), "Shopping");
    if (rand.chance(0.04)) s(d, rand.between(12, 40), rand.pick(["Movie tickets", "Concert", "Bowling"]), "Entertainment");
    if (rand.chance(0.02)) s(d, rand.between(10, 30), "Pharmacy", "Health");
  }
  put("spending", spend);
  put("saved_spends", [
    { id: id(), name: "Coffee", aliases: ["latte"], amount: 5.25, category: "Food & drink", meal_id: null },
    { id: id(), name: "Transit fare", aliases: ["bus", "train"], amount: 2.9, category: "Transport", meal_id: null },
    { id: id(), name: "Groceries", aliases: [], amount: null, category: "Groceries", meal_id: null },
  ]);
  put("subscriptions", [
    ["Music streaming", 10.99, "monthly", -400, null], ["Gym membership", 45, "monthly", -300, null], ["Cloud storage", 2.99, "monthly", -200, null],
    ["Password manager", 36, "yearly", -150, null], ["Video streaming", 15.49, "monthly", -500, -20],
  ].map(([name, amount, cadence, from, cancelled]) => ({
    id: id(), name, amount, cadence, started_on: addDays(today, from), cancelled_on: cancelled === null ? null : addDays(today, cancelled), note: null,
  })));

  return { tables, meta: { start, today, maintainFrom, tripStart, tripEnd, offTarget: [...offTarget].sort(), cut, maintain, dayTotals } };
}
