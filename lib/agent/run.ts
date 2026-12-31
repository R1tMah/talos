// One chat message in, cards out.
//
//   rules first (no model) -> otherwise one model call -> for each proposed tool:
//   code checks -> decide: save | are-you-sure | confirm | fill missing | pick one of three
//
// The model's only output that matters is its tool calls. Its text is discarded.

import type Anthropic from "@anthropic-ai/sdk";
import { catalogChatOptions } from "@/lib/foodCatalog/catalogChatOptions";
import { fmtDay } from "@/lib/date";
import { CHAT_TABS, type TabKey } from "@/lib/tabs";
import { archivedMessage, loadArchived, tabOf } from "./archive";
import { learnedTab, loadPastPicks, suggest } from "./learned";
import { inScope } from "./scope";
import type { CardOption, ChatCard } from "./cards";
import { workoutCsvFormat } from "@/lib/workoutCsvFormat";
import { withOwnerLists } from "./withOwnerLists";
import { TOOL_FEATURE } from "./toolFeature";
import { callerFeatureOn } from "@/lib/features/callerFeatureOn";
import { callClaude } from "@/lib/claude/callClaude";
import { OverCapError } from "@/lib/claude/OverCapError";
import { isClaudeRefused } from "@/lib/claude/isClaudeRefused";
import { AiOffError } from "@/lib/claude/AiOffError";
import { quickLogRedirect } from "./quickLogRedirect";
import { quickLogTab } from "./quickLogTab";
import { estimateCard } from "./estimateCard";
import { matchStatusQuery } from "./matchStatusQuery";
import { readTodayStatus } from "./readTodayStatus";
import { readWeekStatus } from "./readWeekStatus";
import { MODEL } from "./MODEL";
import { JOURNAL_HINT } from "./JOURNAL_HINT";
import { journalRoute } from "./journalRoute";
import { journalCards } from "./journalCards";
import { MODEL_TOOLS, TOOLS } from "./tools";
import { chainEventStarts } from "./tools/calendar/chainEventStarts";
import { LONG_TERM_NAMED } from "./tools/reminders/LONG_TERM_NAMED";
import { verbatim } from "./tools/verbatim";
import type { Check } from "./tools/Check";
import type { Ctx } from "./tools/Ctx";
import type { Resolved } from "./tools/Resolved";

export { MODEL };
const MARGIN = 0.15; // the top reading must lead the runner-up by this much to auto-save
// Tools whose every proposal is confirmed before it's saved (external writes or estimated food ranges).
// With no competing reading, low model confidence would only swap the confirm card for a
// one-option "unsure" card, so the confidence bar is skipped for them.
const ALWAYS_CONFIRMED = new Set(["add_event", "log_food_estimate"]);

export interface Call {
  name: string;
  input: Record<string, unknown>;
}

export interface RunResult {
  cards: ChatCard[];
  route: "rule" | "rule_read" | "model";
  calls: Call[];
}

// ---- Rules: deterministic routing that skips the model ------------------------------

// Words that name a tracker outright. Used to settle the tool choice, never to fill fields.
const NAMED: Record<string, RegExp> = {
  log_leetcode: /\b(leet\s?code|neet\s?code|lc)\b/i,
  // The verb settles which application tool (settleApplications enforces it).
  plan_application: /\bapply\b/i,
  add_application: /\bapplied\b/i,
  add_subscription: /\bsubscri(?:be|bed|bing|ption)s?\b/i,
  cancel_subscription: /\b(?:cancel(?:l?ed)?|unsubscribed)\b/i,
  log_spending: /\b(?:spent|spend|paid|bought)\b|\$\s?\d/i,
  add_long_term_reminder: LONG_TERM_NAMED,
};
const BARE_LEETCODE = /^\s*(?:leet\s?code|lc)(?:\s+problem)?\s*[.!]?\s*$/i;

// Journal labels are settled earlier, by journalRoute.
const NOTE_PREFIX = /^\s*(content ideas?|content|add to talos|talos improvements?|talos idea|talos)\s*[:\-–—]/i;

export function preRoute(ctx: Ctx): Call[] | null {
  const t = ctx.text.trim();

  // A bare number in weight range: "168.4", "169 lb".
  const w = t.match(/^(\d{2,3}(?:\.\d)?)\s*(?:lbs?|pounds)?$/i);
  if (w && Number(w[1]) >= 90 && Number(w[1]) <= 400) {
    return [{ name: "log_weight", input: { weight_lb: Number(w[1]), days_ago: null, note: null, confidence: 1 } }];
  }

  // Exactly a saved meal's name or alias, optionally after "had" / "had my" / "ate".
  const said = t.toLowerCase().replace(/^(?:had|ate)\s+(?:my\s+|a\s+|the\s+)?/, "").replace(/\s+/g, " ").trim();
  const meal = ctx.meals.find((m) => [m.name, ...m.aliases].some((n) => n.toLowerCase().replace(/\s+/g, " ").trim() === said));
  if (meal) return [{ name: "log_saved_meal", input: { meal: meal.name, portions: null, days_ago: null, confidence: 1 } }];

  // Just "leetcode" / "leetcode problem": ask for the problem's name.
  if (BARE_LEETCODE.test(t)) return [{ name: "log_leetcode", input: { title: null, confidence: 1 } }];

  // "content idea: ..." / "talos: ..."
  const n = t.match(NOTE_PREFIX);
  if (n) return [{ name: "add_note", input: { kind: /talos/i.test(n[1]) ? "talos" : "content", text: null, confidence: 1 } }];

  return null;
}

// ---- Apply vs applied: settled by the owner's verb, not the model ---------------------
//
// "apply to Ramp" / "need to apply to Ramp" / "remind me to apply to Ramp" = plan_application
// (the "To apply" list). "applied to Ramp" = add_application. Code corrects the model's pick.

type Tense = "plan" | "done";
const VERB = /\b(apply|applied)\b/gi;
const tenseOf = (verb: string): Tense => (verb.toLowerCase() === "applied" ? "done" : "plan");

/** The verb nearest before the company decides; without one, the message's only verb kind does. */
export function applyTense(text: string, company?: unknown): Tense | null {
  const verbs = [...text.matchAll(VERB)];
  if (!verbs.length) return null;
  const at = typeof company === "string" && company.trim() ? text.toLowerCase().indexOf(company.trim().toLowerCase()) : -1;
  const before = at >= 0 ? verbs.filter((v) => v.index! < at) : [];
  if (before.length) return tenseOf(before[before.length - 1][1]);
  const kinds = new Set(verbs.map((v) => tenseOf(v[1])));
  return kinds.size === 1 ? [...kinds][0] : null;
}

// "apply for SWE at Ramp", "apply to Ramp for/as SWE", "apply to Ramp". Trailing "later",
// "tomorrow", "by Friday" etc. aren't part of either name.
const TRAILING = /[\s,]+(?:later|soon|today|tonight|tomorrow|this week|next week|by .+)\s*[.!]?\s*$/i;
export function postingFrom(text: string): { company: string; position: string | null } | null {
  const t = text.replace(TRAILING, "").replace(/[.!]+\s*$/, "").trim();
  const forAt = t.match(/\bapply\s+for\s+(?:the\s+|an?\s+)?(.+?)\s+(?:role\s+|position\s+|job\s+)?at\s+(.+)$/i);
  if (forAt) return { company: forAt[2].trim(), position: forAt[1].trim() };
  const toFor = t.match(/\bapply\s+(?:to|at|with)\s+(.+?)(?:\s+(?:for|as)\s+(?:the\s+|an?\s+)?(.+))?$/i);
  return toFor ? { company: toFor[1].trim(), position: toFor[2]?.trim() || null } : null;
}

/** Rewrites one proposed call to the tool the verb says; anything else passes through. */
function retense(name: string, input: Record<string, unknown>, text: string): Call {
  const confidence = input.confidence;
  if (name === "add_application" && applyTense(text, input.company) === "plan") {
    return { name: "plan_application", input: { company: input.company, position: input.position ?? null, confidence } };
  }
  if (name === "plan_application" && applyTense(text, input.company) === "done") {
    return {
      name: "add_application",
      input: { company: input.company, position: input.position ?? null, applied_days_ago: null, status: null, confidence },
    };
  }
  // "add a long term reminder to ..." is always long-term, whatever the model picked.
  if (name === "add_reminder" && LONG_TERM_NAMED.test(text)) {
    return { name: "add_long_term_reminder", input: { text: input.text ?? null, show_text: null, due_text: input.due_text ?? null, confidence } };
  }
  // "remind me to apply to Ramp" is a posting to apply to, not a general reminder.
  if (name === "add_reminder") {
    const body = typeof input.text === "string" ? input.text : text;
    const posting = /\bapply\b/i.test(body) && !/\bapplied\b/i.test(body) ? postingFrom(body) : null;
    if (posting) return { name: "plan_application", input: { ...posting, confidence } };
  }
  return { name, input };
}

export function settleApplications(calls: Call[], text: string): Call[] {
  return calls.map((c) => {
    if (c.name !== "no_match") return retense(c.name, c.input, text);
    // The "Where does this go?" options follow the same rule.
    const list = Array.isArray(c.input.candidates) ? (c.input.candidates as { tool?: string; args_json?: string }[]) : [];
    const candidates = list.map((cand) => {
      try {
        const args = JSON.parse(cand.args_json ?? "{}");
        const r = retense(cand.tool ?? "", args, text);
        return { ...cand, tool: r.name, args_json: JSON.stringify(r.input) };
      } catch {
        return cand;
      }
    });
    return { ...c, input: { ...c.input, candidates } };
  });
}

// ---- Model -----------------------------------------------------------------------------

const SYSTEM = `You file short messages from the owner of a personal tracking app. Each message is something they did or want saved: a weigh-in, food, a run, a LeetCode problem, a job application, a reminder, a subscription started or cancelled, money spent, a content idea or an idea for improving this app (Talos).

Journal or diary writing (how the day went, feelings, reflections) is never yours to file, and no tool takes it: call no_match with no candidates.

Job applications go by the owner's verb: "apply to X" (want to, need to, remind me to, apply later) is plan_application, the list of postings to apply to; "applied to X" is add_application, an application already sent. Neither is add_reminder.

"Add a long term reminder to X" (any message saying "long term reminder") is add_long_term_reminder, never add_reminder: put when it should start showing in show_text and the deadline in due_text, as written.

Call one tool per distinct item in the message; a message can hold several. A saved meal with changes is one item: what was left out and what came with it go in that log_saved_meal call, not separate calls. Foods and saved meals are matched against the owner's lists in the context; copy names the way the owner wrote them. Copy only what the owner actually wrote. Never estimate, calculate, convert units or fill in defaults: if a field wasn't said, leave it null. The only exception is log_food_estimate: when the owner describes food or drink they ate that does not match a saved meal or library food in the context and they gave no calorie or protein numbers, call log_food_estimate with estimated calorie and protein ranges (they will confirm before anything is saved); copy name in their own words, pass price only if they explicitly typed a dollar amount with $ (and do not also call log_spending for that food). If they typed calorie or protein numbers, use log_food instead. Dates are handled by code; only set days_ago when the owner names another day.

Money spent with an amount ("$14 chipotle", "uber 18.40") is log_spending. If what they paid for is food or drink they had, also call log_food for the food (a priced meal is both); a non-food purchase is log_spending only. A purchase named after one of the owner's saved spendings (in the context, by name or other name) is log_saved_spend instead of log_spending, with or without an amount. A saved meal and a saved spending linked to each other (marked "logs both" in the context) are one item: call only one of them, whichever the owner named.

Something recommended to the owner (a book, show, album, restaurant, trip, hobby, money move) is add_experience; finishing something from that list ("I finished Atomic Habits", "checked off the Japan trip") is complete_experience. "Sarah recommended…" names who recommended it, not a callback or journal entry.

If nothing fits, or you would be guessing, call no_match with your best readings. Always respond with tool calls only.`;

/**
 * One model call for a message. `only` limits the tools (plus no_match) beyond what a tab chip
 * would. Null when the model fails; OverCapError when the user is over their spending cap.
 */
export async function callModel(ctx: Ctx, only?: readonly string[]): Promise<Call[] | null> {
  const foodName = new Map(ctx.foods.map((f) => [f.id, f.name]));
  const meals = ctx.meals.length
    ? ctx.meals
        .map((m) => {
          const aliases = m.aliases.length ? `; aliases: ${m.aliases.join(", ")}` : "";
          const items = m.items.length
            ? `; ingredients: ${m.items.map((i) => `${i.servings === 1 ? "" : `${i.servings}× `}${foodName.get(i.foodId) ?? "?"}`).join(", ")}`
            : "";
          const spend = m.spend ? `; logs both with saved spending ${m.spend.name}` : "";
          return `- ${m.name} (per ${m.unit})${aliases}${items}${spend}`;
        })
        .join("\n")
    : "(none)";
  const foods = ctx.foods.length
    ? ctx.foods.map((f) => `- ${f.name} (per ${f.unit})${f.aliases.length ? `; aliases: ${f.aliases.join(", ")}` : ""}`).join("\n")
    : "(none)";
  const spends = ctx.savedSpends?.length
    ? ctx.savedSpends
        .map((s) => `- ${s.name} (${s.amount == null ? "amount varies" : `$${s.amount.toFixed(2)}`}, ${s.category})${s.aliases.length ? `; aliases: ${s.aliases.join(", ")}` : ""}${s.meal ? `; logs both with saved meal ${s.meal.name}` : ""}`)
        .join("\n")
    : "(none)";
  try {
    const res = await callClaude(ctx.db, 20_000, (c) => c.messages.create({
      model: MODEL,
      max_tokens: 4000,
      output_config: { effort: "low" },
      system: SYSTEM,
      // A tab chip narrows the tools to that tab's (plus no_match); otherwise all of them.
      tools: withOwnerLists(
        (only
          ? MODEL_TOOLS.filter((t) => t.name === "no_match" || only.includes(t.name))
          : ctx.tab ? MODEL_TOOLS.filter((t) => t.name === "no_match" || inScope(ctx.tab, t.name)) : MODEL_TOOLS)
          .filter((t) => ctx.owner || t.name !== "add_long_term_reminder")
          .filter((t) => !TOOL_FEATURE[t.name] || ctx.features?.has(TOOL_FEATURE[t.name])),
        ctx,
      ),
      tool_choice: { type: "auto" },
      messages: [
        {
          role: "user",
          content: `<context>\nToday: ${ctx.today} (${fmtDay(ctx.today)})${ctx.clock ? `\nNow: ${ctx.clock}` : ""}\nSaved meals:\n${meals}\nFoods:\n${foods}\nSaved spendings:\n${spends}${
            ctx.tab ? `\nTab: the owner filed this message under ${CHAT_TABS.find((t) => t.key === ctx.tab)!.label}.` : ""
          }\n</context>\n\n<message>\n${ctx.text}\n</message>`,
        },
      ],
    }));
    if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") {
      console.error(`[agent] model stopped: ${res.stop_reason}`);
      return null;
    }
    return res.content
      .filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use")
      .map((b) => ({ name: b.name, input: (b.input ?? {}) as Record<string, unknown> }));
  } catch (e) {
    if (isClaudeRefused(e)) throw e;
    // Status and message only; never the request (it holds the owner's text) or the key.
    const err = e as { status?: number; message?: string };
    console.error(`[agent] model call failed: ${err.status ?? ""} ${String(err.message ?? e).slice(0, 300)}`);
    return null;
  }
}

// ---- Decide ------------------------------------------------------------------------------

/** Stores a write waiting on the owner and returns its id. */
export type Propose = (tool: string, resolved: Resolved, option?: boolean) => Promise<string>;

const confOf = (input: Record<string, unknown>) => (typeof input.confidence === "number" ? input.confidence : 0);

async function optionsFrom(name: string, check: Check, propose: Propose): Promise<CardOption[]> {
  const display = TOOLS[name]?.display ?? name;
  const tab = (r: Resolved) => tabOf(name, r) ?? undefined;
  if (check.status === "ready") return [{ tool: display, fields: check.fields, proposalId: await propose(name, check.resolved, true), tab: tab(check.resolved) }];
  if (check.status === "ambiguous")
    return Promise.all(check.options.map(async (o) => ({ tool: display, fields: o.fields, proposalId: await propose(name, o.resolved, true), tab: tab(o.resolved) })));
  return [];
}

/** no_match candidates, checked like any other proposal. Unusable ones are dropped. */
async function candidates(calls: Call[], ctx: Ctx) {
  const out: { name: string; confidence: number; check: Check }[] = [];
  for (const c of calls.filter((c) => c.name === "no_match")) {
    const list = Array.isArray(c.input.candidates) ? c.input.candidates : [];
    for (const cand of list.slice(0, 3) as { tool?: string; args_json?: string; confidence?: number }[]) {
      const tool = cand.tool ? TOOLS[cand.tool] : undefined;
      if (!tool?.check) continue;
      let args: Record<string, unknown>;
      try {
        args = JSON.parse(cand.args_json ?? "{}");
      } catch {
        continue;
      }
      const tab = tabOf(cand.tool!, args);
      if (tab && ctx.archived?.has(tab)) continue; // never offered while archived
      if (!inScope(ctx.tab, cand.tool!)) continue; // a tab chip keeps it to that tab
      out.push({ name: cand.tool!, confidence: cand.confidence ?? 0, check: await tool.check(args, ctx) });
    }
  }
  return out;
}

/**
 * A saved meal and a saved spending linked to each other log both from either one. When a
 * message's calls name both halves of one pair for the same day ("burrito bowl from
 * chipotle"), they may be one purchase or two, so neither is logged on a guess: the pair
 * becomes one "which did you mean" card with both readings, and the owner picks. Returns
 * the call indexes paired up this way.
 */
export async function linkedTwins(calls: Call[], ctx: Ctx): Promise<[number, number][]> {
  const checks = await Promise.all(
    calls.map((c) => (c.name === "log_saved_meal" || c.name === "log_saved_spend" ? TOOLS[c.name].check!(c.input, ctx) : null)),
  );
  // Every reading of a call: its resolved args, or each "did you mean" option's.
  const readings = (k: number): Resolved[] => {
    const r = checks[k];
    if (!r) return [];
    if (r.status === "ready" || r.status === "missing") return [r.resolved];
    if (r.status === "ambiguous") return r.options.map((o) => o.resolved);
    return [];
  };
  const mealOfSpend = (x: Resolved) => ctx.savedSpends?.find((s) => s.id === x.saved_id)?.meal?.id;
  const pairs: [number, number][] = [];
  const used = new Set<number>();
  calls.forEach((c, i) => {
    if (c.name !== "log_saved_spend" || used.has(i)) return;
    const spends = readings(i);
    const j = calls.findIndex((m, k) =>
      m.name === "log_saved_meal" && !used.has(k)
      && readings(k).some((x) => spends.some((y) => mealOfSpend(y) === x.meal_id && y.date === x.date)));
    if (j < 0) return;
    used.add(i).add(j);
    pairs.push([j, i]);
  });
  return pairs;
}

export async function decide(rawCalls: Call[], ctx: Ctx, threshold: number, propose: Propose): Promise<ChatCard[]> {
  const calls = chainEventStarts(rawCalls);
  const alts = await candidates(calls, ctx);
  const runnerUp = Math.max(0, ...alts.map((a) => a.confidence));
  const all = calls.filter((c) => c.name !== "no_match" && TOOLS[c.name]?.check);
  const cards: ChatCard[] = [];
  // Both halves of a linked saved meal and saved spending: one card, the owner picks.
  const twins = await linkedTwins(all, ctx);
  for (const pair of twins) {
    const options: CardOption[] = [];
    for (const k of pair) {
      const check = await TOOLS[all[k].name].check!(all[k].input, ctx);
      // A reading still missing a value is offered as is: committing it asks for the value.
      const fromCheck = check.status === "missing"
        ? [{ tool: TOOLS[all[k].name].display, fields: [["", check.title]] as [string, string][], proposalId: await propose(all[k].name, check.resolved, true), tab: tabOf(all[k].name, check.resolved) ?? undefined }]
        : await optionsFrom(all[k].name, check, propose);
      options.push(...fromCheck.slice(0, 2));
    }
    cards.push({ kind: "unsure", title: "One purchase, or two? Each logs the meal and the spending.", options });
  }
  const paired = new Set(twins.flat());
  const writes = all.filter((_, i) => !paired.has(i));
  const saved: { name: string; resolved: Resolved }[] = [];

  let catalogLookups = 0;
  for (const call of writes) {
    if (call.name === "add_long_term_reminder" && !ctx.owner) {
      cards.push({ kind: "failed", detail: "Long-term reminders are only available to the owner." });
      continue;
    }
    const tool = TOOLS[call.name];
    const tab = tabOf(call.name, call.input);
    if (tab && ctx.archived?.has(tab)) {
      cards.push({ kind: "failed", detail: archivedMessage(tab, ctx.owner) });
      continue;
    }
    const check = await tool.check!(call.input, ctx);

    if (check.status === "invalid") {
      cards.push({ kind: "failed", detail: check.detail });
      continue;
    }
    if (check.status === "missing") {
      cards.push({ kind: "missing", title: check.title, missing: check.missing, proposalId: await propose(call.name, check.resolved) });
      continue;
    }
    if (check.status === "ambiguous") {
      cards.push({ kind: "unsure", title: check.title, options: await optionsFrom(call.name, check, propose) });
      continue;
    }

    // Model confidence alone is poorly calibrated; it also has to clearly lead the alternatives.
    // The owner named the tracker ("leetcode ...") or picked its chip: which tool is settled,
    // so model confidence and the runner-up margin don't apply. Fields were still checked above.
    const named = (ctx.tab != null && inScope(ctx.tab, call.name)) || NAMED[call.name]?.test(ctx.text) === true;
    const conf = confOf(call.input);
    const settled = ALWAYS_CONFIRMED.has(call.name) && alts.length === 0;
    if (!named && !settled && (conf < threshold || conf - runnerUp < MARGIN)) {
      const options = [...(await optionsFrom(call.name, check, propose))];
      for (const a of alts) if (options.length < 3) options.push(...(await optionsFrom(a.name, a.check, propose)));
      cards.push({ kind: "unsure", options: options.slice(0, 3) });
      continue;
    }
    if (check.warnings.length) {
      cards.push({
        kind: "warning", detail: check.warnings.join(" "), proposalId: await propose(call.name, check.resolved), text: ctx.text,
        ...(tool.confirm ? { title: tool.confirm.title, action: tool.confirm.action } : {}),
      });
      continue;
    }
    if (call.name === "log_food_estimate") {
      const query = verbatim(call.input.name, ctx.text);
      // The catalog options below are one serving. An amount outside the product name
      // belongs to the existing estimate flow, where the model saw the full message.
      const context = query ? ctx.text.replace(query, "") : "";
      const hasQuantity = /[0-9½¼¾]|\b(one|two|three|four|five|six|seven|eight|nine|ten|half|quarter|double|couple|several)\b/i.test(context);
      if (query && !hasQuantity && check.resolved.price == null && typeof check.resolved.date === "string" && catalogLookups < 2) {
        catalogLookups++;
        const options = await catalogChatOptions(query, check.resolved.date);
        if (options.branded.length || options.generic.length) {
          cards.push({
            kind: "unsure",
            title: "Confirm the food and serving shown, or choose the estimate",
            options: [
              ...(await optionsFrom("log_food", { status: "ambiguous", options: options.branded }, propose)),
              ...(await optionsFrom(call.name, { status: "ambiguous", options: options.generic }, propose)),
              ...(await optionsFrom(call.name, check, propose)),
            ],
          });
          continue;
        }
      }
      cards.push(estimateCard(check.resolved, await propose(call.name, check.resolved)));
      continue;
    }
    const out = await commitCard(call.name, check.resolved, ctx, propose, { left: false });
    if (out[0]?.kind === "saved") saved.push({ name: call.name, resolved: check.resolved });
    cards.push(...out);
  }

  // One "left today" after all the message's food is in, per day logged to.
  for (const date of foodDates(saved)) {
    const left = await leftCard(ctx.db, date);
    if (left) cards.push(left);
  }

  if (!all.length) {
    const options: CardOption[] = [];
    for (const a of alts.sort((x, y) => y.confidence - x.confidence)) if (options.length < 3) options.push(...(await optionsFrom(a.name, a.check, propose)));
    cards.push(options.length ? { kind: "unsure", options: options.slice(0, 3) } : { kind: "failed", detail: `Couldn't tell where this goes. ${JOURNAL_HINT}` });
  }
  // Put what the owner chose for a message like this before first. A tab chip already settled it.
  if (ctx.tab || !cards.some((c) => c.kind === "unsure" && !c.title)) return cards;
  return suggest(cards, learnedTab(ctx.text, await loadPastPicks(ctx.db), ctx.archived ?? new Set()));
}

// Tools that log food: after they save, chat says what's left of that day's calories and protein.
const FOOD_TOOLS = new Set(["log_food", "log_food_estimate", "log_saved_meal"]);

/**
 * That day's calories and protein against its targets, after everything just logged.
 * Null if either can't be read: the food is saved either way, so nothing fails over it.
 */
export async function leftCard(db: Ctx["db"], date: string): Promise<ChatCard | null> {
  try {
    const [day, targets] = await Promise.all([
      db.from("daily_totals").select("calories, protein_g").eq("logical_date", date).maybeSingle(),
      db.rpc("targets_for", { p_date: date }),
    ]);
    if (day.error || targets.error) return null;
    const t = (Array.isArray(targets.data) ? targets.data[0] : targets.data) as { calorie_target?: unknown; protein_target_g?: unknown } | null;
    const calTarget = Number(t?.calorie_target), proteinTarget = Number(t?.protein_target_g);
    if (!Number.isFinite(calTarget) || !Number.isFinite(proteinTarget)) return null;
    return {
      kind: "left", date, calTarget, proteinTarget,
      cal: Number(day.data?.calories ?? 0), protein: Number(day.data?.protein_g ?? 0),
    };
  } catch {
    return null;
  }
}

/** The food tools' saved dates in `cards`' order of tools, once each. */
const foodDates = (saved: { name: string; resolved: Resolved }[]) =>
  [...new Set(saved.filter((s) => FOOD_TOOLS.has(s.name) && typeof s.resolved.date === "string").map((s) => s.resolved.date as string))];

/**
 * Commits a checked proposal and turns the result into cards (a save can carry a follow-up offer).
 * A food save ends with what's left for the day, unless `left: false` (decide() adds one for the
 * whole message instead, so three foods in one message get one summary).
 */
export async function commitCard(
  name: string, resolved: Resolved, ctx: Pick<Ctx, "db" | "archived" | "owner">, propose: Propose, opts: { left?: boolean } = {},
): Promise<ChatCard[]> {
  const cards = await commitCards(name, resolved, ctx, propose);
  if (opts.left !== false && cards[0]?.kind === "saved") {
    for (const date of foodDates([{ name, resolved }])) {
      const left = await leftCard(ctx.db, date);
      if (left) cards.push(left);
    }
  }
  return cards;
}

async function commitCards(name: string, resolved: Resolved, ctx: Pick<Ctx, "db" | "archived" | "owner">, propose: Propose): Promise<ChatCard[]> {
  const tool = TOOLS[name];
  if (!tool) return [{ kind: "failed" }];
  if (name === "add_long_term_reminder" && !ctx.owner) {
    const { data, error } = await ctx.db.rpc("is_owner");
    if (error || data !== true) return [{ kind: "failed", detail: "Long-term reminders are only available to the owner." }];
  }
  // Every chat write (and every confirm) passes through here: an archived tab is refused
  // even for a proposal made before it was archived.
  const archived = ctx.archived ?? (await loadArchived(ctx.db));
  const tab = tabOf(name, resolved);
  if (tab && archived.has(tab)) return [{ kind: "failed", detail: archivedMessage(tab, ctx.owner) }];
  // And a tool that reaches Google or the portfolio, once its switch is off.
  const feature = TOOL_FEATURE[name];
  if (feature && !(await callerFeatureOn(ctx.db, feature))) return [{ kind: "failed", detail: `${feature} is switched off for this account. Turn it on in Settings.` }];
  const out = await tool.commit(resolved, ctx.db);
  if (out.status === "confirm") return [{ kind: "confirm", title: out.title, changes: out.changes, proposalId: await propose(out.tool, out.resolved) }];
  if (out.status === "missing") return [{ kind: "missing", title: out.title, missing: out.missing, proposalId: await propose(out.tool, out.resolved) }];
  if (out.status === "failed") return [{ kind: "failed", detail: out.detail }];
  const cards: ChatCard[] = [{
    kind: "saved", label: out.label, actionId: out.actionId,
    ...(out.googleEvent ? { googleEvent: out.googleEvent } : {}), ...(out.journal ? { journal: out.journal } : {}),
    ...(out.view ? { view: out.view } : {}), ...(tab ? { tab } : {}),
  }];
  for (const extra of out.also ?? []) {
    cards.push(extra.notSaved
      ? { kind: "failed", message: extra.label }
      : { kind: "saved", label: extra.label, actionId: extra.actionId, ...(extra.view ? { view: extra.view } : {}) });
  }
  const offerTab = out.offer ? tabOf(out.offer.tool, out.offer.resolved) : null;
  if (out.offer && !(offerTab && archived.has(offerTab))) {
    cards.push({ kind: "missing", title: out.offer.title, missing: out.offer.missing, proposalId: await propose(out.offer.tool, out.offer.resolved) });
  }
  // Follow-on writes (Save EOD's tab entries): each through this same path, so each gets its
  // own saved card and Undo, confirm card, or failure, and archived tabs are still refused.
  for (const next of out.then ?? []) cards.push(...(await commitCards(next.tool, next.resolved, { ...ctx, archived }, propose)));
  return cards;
}

export async function run(ctx: Ctx, threshold: number, propose: Propose): Promise<RunResult> {
  // A pasted Liftoff or Hevy export goes to the Lifts import whatever chip is picked: code parses it, no model.
  if (workoutCsvFormat(ctx.text)) {
    const calls: Call[] = [{ name: "import_liftoff", input: { confidence: 1 } }];
    return { route: "rule", calls, cards: await decide(calls, ctx, threshold, propose) };
  }
  if (ctx.tab && ctx.archived?.has(ctx.tab)) return { route: "rule", calls: [], cards: [{ kind: "failed", detail: archivedMessage(ctx.tab as TabKey, ctx.owner) }] };
  // A journal entry, by chip, label or the "Which journal?" answer: settled by code, and never
  // sent to a model, whatever other chip is picked.
  const journal = journalRoute(ctx);
  if (journal) return { route: "rule", calls: [], cards: await journalCards(journal, ctx, propose) };
  if (ctx.tab) {
    // Content / Talos chip: the whole message is the note, saved as typed. No model.
    if (ctx.tab === "content" || ctx.tab === "talos") {
      const calls: Call[] = [{ name: "add_note", input: { kind: ctx.tab, text: null, confidence: 1 } }];
      return { route: "rule", calls, cards: await decide(calls, ctx, threshold, propose) };
    }
  }
  const statusQuery = matchStatusQuery(ctx.text);
  if (statusQuery) {
    return {
      route: "rule_read",
      calls: [],
      cards: [statusQuery === "today" ? await readTodayStatus(ctx) : await readWeekStatus(ctx)],
    };
  }
  const ruled = preRoute(ctx);
  // A rule match outside the chosen tab ("168" under Runs) goes to the model instead.
  if (ruled && ruled.every((c) => inScope(ctx.tab, c.name))) return { route: "rule", calls: ruled, cards: await decide(ruled, ctx, threshold, propose) };
  let raw: Call[] | null;
  try {
    raw = await callModel(ctx);
  } catch (e) {
    // AI off: Quick log. The refusal came before any network call, and nothing is guessed.
    if (!(e instanceof AiOffError)) throw e;
    const named = Object.keys(NAMED).filter((k) => NAMED[k].test(ctx.text));
    return { route: "rule", calls: [], cards: [await quickLogRedirect(ctx.db, quickLogTab(ctx.tab, named, ctx.archived))] };
  }
  if (!raw) return { route: "model", calls: [], cards: [{ kind: "failed" }] };
  const calls = settleApplications(raw, ctx.text).filter((c) => inScope(ctx.tab, c.name));
  return { route: "model", calls, cards: await decide(calls, ctx, threshold, propose) };
}

