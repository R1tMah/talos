// The Claude connector's spending tools (spec: tmp/builders/connector-spec-v2.md, slice 2).
//
// Manual spending only: the `spending` table, which chat and the Spending tab write. Never
// the bank side of Finances (Plaid accounts, transactions, balances, Vanguard).
//
// log_spending writes through saveSpending, the function chat's log_spending uses
// (lib/agent/tools/spending), for today's logical day or a day the owner named within the last 7
// (logDay in args.ts). The amount and what was bought come from the owner's message: written as
// money ("$12", "12 bucks") and in their words, they log straight away; a bare number or a label
// that isn't their words asks one question first (amountIn, wordsIn). With no category given,
// guessSpendCategory picks one from words that nearly always mean it, else Other. Categories
// are the owner's own list (spend_categories), read on each call: one not in it is refused,
// naming the ones there are.
// update_spending changes one existing entry through update_spending, the function the
// Spending tab's edit uses (lib/spendingData.ts), which logs an actions row, so Undo puts the
// old values back. Rows added from a bank transaction stay as Finances made them.
// spending_totals reads the Spending tab's numbers: this month and the owner's rolling window, by
// category, from the same summaries the tab shows (lib/spending.ts), over every spending row,
// including ones the owner added from a bank transaction ("Add to spending"): the owner chose
// to count those, so the totals match the Spending tab and the weekly email. No bank data is read.

import { saveSpending } from "@/lib/agent/tools/spending/saveSpending";
import { rpc } from "@/lib/agent/tools/rpc";
import { addDays, fmtDay } from "@/lib/date";
import { loadOwnerList } from "@/lib/loadOwnerList";
import { loadSpendingWindow } from "@/lib/loadSpendingWindow";
import {
  liveCategories, liveCategory, monthOf, monthSummary, rollingStart, rollingSummary, shownCategory, type Spend,
  type SpendCategory, type SpendCategoryRow,
} from "@/lib/spending";
import { ask, CONFIRM_TOKEN_PROP, confirmGate, dateConflict, dayLabel, idArg, isOutcome, likePattern, logDay, noChange, ownerDay, pastDayLead, realDate, writtenDays } from "./args";
import { amountIn } from "./amountIn";
import { guessSpendCategory } from "./guessSpendCategory";
import type { ConnectorDb, ConnectorTool, ToolOutcome } from "./types";
import { fmtSetFor } from "./reminders";
import { ownerToday } from "./weight";
import { wordsIn } from "./wordsIn";
import { money } from "@/lib/money";
import { monthLabel } from "@/lib/monthLabel";

export const LOG_SPENDING_TOOL = "mcp:log_spending";
export const UPDATE_SPENDING_TOOL = "mcp:update_spending";

const refused = (reason: string, code: string): ToolOutcome => ({ status: "refused", reason, code });

/** The owner's categories, or a thrown error when they can't be read. */
async function categoriesOf(db: ConnectorDb): Promise<SpendCategoryRow[]> {
  const list = await loadOwnerList(db, "spend");
  if (!list) throw new Error("couldn't read spending categories");
  return list;
}

const notACategory = (arg: string, given: unknown, list: SpendCategoryRow[]) =>
  refused(`"${String(given)}" isn't one of the owner's spending categories. ${arg} must be one of: ${liveCategories(list).join(", ")}. Nothing was saved.`, "bad_input");
/** Chat asks before saving more than this for one purchase (its log_spending warning). */
const LARGE = 1000;

const logSpending: ConnectorTool = {
  name: "log_spending",
  title: "Log spending",
  description:
    "Logs money the owner spent to TALOS Spending, for today's logical day (days start at 4am), or for a day the owner named: date, YYYY-MM-DD, " +
    "today or up to 7 days back (older days are logged in TALOS, Finances > Spending). Today and yesterday log straight away; 2 to 7 days back asks first, naming the day. One call per purchase. " +
    "amount is the amount the owner typed: as money ('$12', '12 bucks', '12 dollars') it logs straight away; a plain number ('spent 12 on lunch') asks them first. " +
    "what is what they bought, in their words (their own phrase, or their words in another order); any other label asks them first. " +
    "category is the closest of the owner's spending categories (Food & drink, Groceries, Transport, Shopping, Entertainment, School, Health and Other to start; they can rename, remove and add their own, " +
    "and an unknown one is refused with the current list); leave it out when unsure and the tool guesses from the words (else Other), and the receipt says it was guessed. " +
    "Food they ate with a price goes through log_food's price instead. " +
    "The result is saved (with a receipt), needs_input (ask its question; call again with confirmed true and the question's confirm_token only if they say yes), or refused (say why).",
  annotations: { readOnlyHint: false, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["amount", "what", "source_text"],
    properties: {
      amount: { type: "number", exclusiveMinimum: 0, description: "The dollars the owner typed, e.g. 14.5 for '$14.50' or '14.50 bucks'." },
      what: { type: "string", description: "What they bought or paid for, in their words, without the amount." },
      category: { type: "string", description: "The closest of the owner's spending categories, by name. Leave out when unsure: the tool guesses, else Other." },
      date: { type: "string", description: "YYYY-MM-DD by the 4am logical day, only when the owner named a day ('yesterday', 'on Monday'): today or up to 7 days back. Leave out for today." },
      confirmed: { type: "boolean", description: "True only after the owner said yes to a question this tool asked." },
      confirm_token: CONFIRM_TOKEN_PROP,
      source_text: { type: "string", description: "Every message the owner sent about this purchase, exactly as written, in order, one per line." },
    },
  },

  async run(db, input, { now }) {
    const text = typeof input.source_text === "string" ? input.source_text : "";
    if (!text.trim()) return refused("source_text is required: pass the owner's exact words.", "missing_source_text");
    const amount = input.amount;
    if (amount == null) return { status: "needs_input", question: "How much was it?" };
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) return refused("amount must be a number more than 0.", "bad_input");
    const written = amountIn(amount, text);
    if (!written) return refused(`The owner didn't write ${amount}, so it can't be the amount.`, "not_in_source_text");
    if (typeof input.what !== "string" || !input.what.trim()) return { status: "needs_input", question: "What was it for?" };
    const label = wordsIn(input.what, text);
    const what = label.text;
    const list = await categoriesOf(db);
    const named = input.category == null ? null : liveCategory(list, input.category);
    if (input.category != null && !named) return notACategory("category", input.category, list);
    const guessed = named ? null : guessSpendCategory(what, text, list);
    const category: SpendCategory = named ?? guessed ?? "Other";
    const cents = Math.round(amount * 100) / 100;
    const today = await ownerToday(db, now);
    if (!today) throw new Error("couldn't read settings");
    const date = logDay(input.date, today, "Finances > Spending");
    if (isOutcome(date)) return date;
    const conflict = dateConflict(date, text);
    if (conflict) return conflict;
    const plain = `Log ${money(cents)} for ${what} (${category}), ${fmtSetFor(date, today)}?`;
    // Every reason to ask goes in one question; with none, it logs straight away.
    const why = [
      pastDayLead(date, today),
      written === "bare" ? `The owner wrote ${amount} without a $ or "dollars".` : null,
      label.match === "other" ? `"${what}" isn't in the owner's words.` : null,
    ].filter((x): x is string => !!x);
    const question = why.length ? `${why.join(" ")} ${plain}` : cents > LARGE ? plain : null;
    const gate = confirmGate(input, "log_spending", question, { date, amount: cents, what, category }, plain);
    if (gate) return gate;
    const out = await saveSpending(db, { date, amount: cents, what, category }, LOG_SPENDING_TOOL);
    if (out?.status !== "saved" || !out.row) throw new Error("log_spending failed");
    const row = out.row;
    return {
      status: "saved",
      receipt: {
        summary: `Spent ${money(Number(row.amount))}, ${String(row.what)} (${String(row.category)}${guessed ? ", guessed: change it with update_spending if it's wrong" : ""}), ${fmtDay(String(row.logical_date))}.`,
        table: "spending",
        row_id: String(row.id),
        logical_date: String(row.logical_date),
        action_id: out.action_id ?? null,
        amount: Number(row.amount),
        what: String(row.what),
        category: String(row.category),
        category_guessed: guessed != null,
      },
    };
  },
};

// ---- update_spending -------------------------------------------------------------------------

type SpendRow = {
  id: string; logical_date: string; created_at: string; amount: number; what: string; category: string; note: string | null;
  food_log_id: string | null; finance_transaction_id: string | null;
};
const SPEND_COLS = "id, logical_date, created_at, amount, what, category, note, food_log_id, finance_transaction_id";
/** How far back a new date can go: a year, as add_reminder reaches forward. */
const BACK = 365;
/** Entries read for a lookup by words: enough to show options, and one more than that shows there are more. */
const LOOKUP = 50;

const spendOption = (r: SpendRow, today: string) =>
  `${r.what}, ${money(Number(r.amount))} (${r.category}), ${fmtSetFor(r.logical_date, today)} [spending_id ${r.id}]`;
const BANK = "It was added from a bank transaction, so it stays as Finances made it and can't be changed here. Nothing was changed.";

const updateSpending: ConnectorTool = {
  name: "update_spending",
  title: "Change a spending entry",
  description:
    "Changes one spending entry the owner already logged ('I paid $14 for that, not $12', 'that was Transport', 'that was yesterday'). Not for new spending (log_spending). " +
    "Find it by spending_id (from a receipt's row_id or an option this tool returned), or by what (words from the entry, e.g. 'uber'), optionally with its current amount and its day. " +
    "Then only what the owner changes: new_amount (the amount they typed; a plain number without a $ or 'dollars' asks first), new_what (their words; any other label asks first), new_category (one of the owner's spending categories; an unknown one is refused with the list), " +
    "new_date (YYYY-MM-DD by the 4am logical day: today or earlier, within a year). Everything else stays as it is. " +
    "Entries added from a bank transaction can't be changed here. Returns saved (with a receipt: each change from and to), " +
    "needs_input (when it lists options, show the owner the entries without the ids and call again with spending_id set to the one they pick; " +
    "when it asks to confirm, call again with confirmed true and the question's confirm_token only if they say yes), or refused (say why).",
  annotations: { readOnlyHint: false, destructiveHint: true },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["source_text"],
    properties: {
      spending_id: { type: "string", description: "The entry's id: a log_spending receipt's row_id, or the spending_id from an option this tool returned." },
      what: { type: "string", description: "Words from the entry to find it by, e.g. 'uber'. Not needed with spending_id." },
      amount: { type: "number", exclusiveMinimum: 0, description: "The entry's current amount, to narrow the search. Leave out if not known." },
      date: { type: "string", description: "The entry's day (YYYY-MM-DD), to narrow the search. Leave out if not known." },
      new_amount: { type: "number", exclusiveMinimum: 0, description: "The right amount, as the owner typed it (14 for '$14' or '14 bucks')." },
      new_what: { type: "string", description: "What it was for, in the owner's words. Leave out unless they change it." },
      new_category: { type: "string", description: "The category, by name, when the owner changes it." },
      new_date: { type: "string", description: "The right day, YYYY-MM-DD, when the owner changes it: today or earlier, within a year." },
      confirmed: { type: "boolean", description: "True only after the owner said yes to a question this tool asked." },
      confirm_token: CONFIRM_TOKEN_PROP,
      source_text: { type: "string", description: "Every message the owner sent about this entry and the change, exactly as written, in order, one per line." },
    },
  },

  async run(db, input, { now }) {
    const text = typeof input.source_text === "string" ? input.source_text : "";
    if (!text.trim()) return refused("source_text is required: pass the owner's exact words.", "missing_source_text");
    const id = idArg(input.spending_id);
    if (id === "bad") return refused("spending_id must be a receipt's row_id or an id from an option this tool returned.", "bad_input");
    const { today } = await ownerDay(db, now);
    const from = addDays(today, -BACK);

    // ---- The changes, each checked on its own.
    const change: { amount?: number; what?: string; category?: SpendCategory; date?: string } = {};
    // Reasons to ask before saving (a bare amount, a label not in the owner's words), in one question.
    const why: string[] = [];
    if (input.new_amount != null) {
      const a = input.new_amount;
      if (typeof a !== "number" || !Number.isFinite(a) || a <= 0) return refused("new_amount must be a number more than 0.", "bad_input");
      const written = amountIn(a, text);
      if (!written) return refused(`The owner didn't write ${a}, so it can't be the new amount.`, "not_in_source_text");
      if (written === "bare") why.push(`The owner wrote ${a} without a $ or "dollars".`);
      change.amount = Math.round(a * 100) / 100;
    }
    if (input.new_what != null) {
      if (typeof input.new_what !== "string" || !input.new_what.trim()) return ask("What was it for?");
      const w = wordsIn(input.new_what, text);
      if (w.match === "other") why.push(`"${w.text}" isn't in the owner's words.`);
      change.what = w.text;
    }
    if (input.new_category != null) {
      const list = await categoriesOf(db);
      const named = liveCategory(list, input.new_category);
      if (!named) return notACategory("new_category", input.new_category, list);
      change.category = named;
    }
    if (input.new_date != null) {
      const d = typeof input.new_date === "string" ? input.new_date.trim() : "";
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !realDate(d)) return ask(`Which day was it? "${String(input.new_date)}" isn't one calendar date.`);
      if (d > today) return refused(`${fmtSetFor(d, today)} is after today (${fmtSetFor(today, today)}). Nothing was changed.`, "future_date");
      if (d < from) return refused(`${fmtSetFor(d, today)} is more than a year ago (the earliest is ${fmtSetFor(from, today)}). Nothing was changed.`, "too_far");
      change.date = d;
    }
    if (!Object.keys(change).length) return ask("What should change: the amount, what it was for, the category or the day?");

    // ---- Which entry.
    let row: SpendRow;
    if (id) {
      const { data, error } = await db.from("spending").select(SPEND_COLS).eq("id", id).is("deleted_at", null).maybeSingle();
      if (error) throw new Error("couldn't read spending");
      if (!data) return refused("No spending entry has that spending_id (or it was removed). Nothing was changed.", "not_found");
      row = data as SpendRow;
    } else {
      const words = typeof input.what === "string" ? input.what.trim() : "";
      if (!words) return ask("Which entry? Say what it was for.");
      const amount = input.amount;
      if (amount != null && (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0)) return refused("amount must be a number more than 0.", "bad_input");
      const day = input.date;
      if (day != null && (typeof day !== "string" || !realDate(day))) return refused("date must be a real date as YYYY-MM-DD.", "bad_input");
      // Filtered in the database (any age), newest first, so a match is unique only when it's the only one there is.
      // Only entries this tool can change are candidates, read on their own so bank rows never crowd
      // one out. Bank rows that match are read too: with any, even one candidate is asked about, since
      // the owner may mean the bank one (which can't be changed here).
      const find = (bank: boolean) => {
        let q = db.from("spending").select(SPEND_COLS).is("deleted_at", null).ilike("what", `%${likePattern(words)}%`);
        q = bank ? q.not("finance_transaction_id", "is", null) : q.is("finance_transaction_id", null);
        if (amount != null) q = q.eq("amount", Math.round(Number(amount) * 100) / 100);
        if (day != null) q = q.eq("logical_date", String(day));
        return q.order("logical_date", { ascending: false }).order("created_at", { ascending: false }).limit(LOOKUP + 1);
      };
      const [mine, bank] = await Promise.all([find(false), find(true)]);
      if (mine.error || !mine.data || bank.error) throw new Error("couldn't read spending");
      const data = mine.data as SpendRow[];
      const want = words.toLowerCase();
      const hits = data.filter((r) => r.what.toLowerCase().includes(want));
      const bankHits = ((bank.data ?? []) as SpendRow[]).filter((r) => r.what.toLowerCase().includes(want)).length;
      const what = `"${words}"${amount != null ? ` for ${money(Number(amount))}` : ""}${day ? ` on ${fmtSetFor(String(day), today)}` : ""}`;
      if (!hits.length) {
        if (bankHits) return refused(`Every entry matching ${what} was added from a bank transaction. ${BANK}`, "bank_transaction");
        return refused(`No spending entry matches ${what}. Nothing was changed.`, "not_found");
      }
      if (hits.length === 1 && data.length <= LOOKUP && !bankHits) row = hits[0];
      else {
        const shown = hits.slice(0, 10);
        const many = data.length > LOOKUP ? `more than ${LOOKUP}` : String(hits.length);
        return ask(
          `"${words}" matches ${many} entries: ${shown.map((r) => spendOption(r, today)).join("; ")}` +
            `${hits.length > shown.length || data.length > LOOKUP ? ` (the ${shown.length} latest shown; the owner can name the amount or day)` : ""}.` +
            `${bankHits ? ` ${bankHits > LOOKUP ? `More than ${LOOKUP}` : bankHits} more ${bankHits === 1 ? "was" : "were"} added from a bank transaction and can't be changed here.` : ""} Which one?`,
          shown.map((r) => spendOption(r, today)),
        );
      }
    }
    if (row.finance_transaction_id != null) return refused(`${row.what}, ${money(Number(row.amount))} on ${fmtSetFor(row.logical_date, today)}: ${BANK}`, "bank_transaction");

    // A new day must agree with the days the owner wrote out, other than the day passed to find the
    // entry: "move the Nov 29 Uber to yesterday" (date 2026-11-29) names Nov 29 only to find it.
    if (change.date) {
      const said = writtenDays(text);
      // Only the day the request used to find the entry (date) is set aside; the stored day itself
      // isn't, since "that was Nov 29" may name it as where the entry belongs.
      const lookupDay = typeof input.date === "string" && realDate(input.date) ? input.date : "";
      if (lookupDay) (said.delete(lookupDay), said.delete(lookupDay.slice(5)));
      if (said.size && !said.has(change.date) && !said.has(change.date.slice(5))) {
        return ask(`The owner wrote ${[...said].join(", ")}, which isn't ${dayLabel(change.date)}. Which day should it be? Pass it as new_date (YYYY-MM-DD).`);
      }
    }

    // ---- What changes: only the fields named; the rest are re-sent as they are.
    const old = { amount: Number(row.amount), what: row.what, category: row.category, date: row.logical_date };
    const next = { ...old, ...change };
    const show = {
      amount: (v: number) => money(v), what: (v: string) => `"${v}"`, category: (v: string) => v, date: (v: string) => fmtSetFor(v, today),
    } as const;
    const diffs = (Object.keys(change) as (keyof typeof old)[]).filter((k) => next[k] !== old[k]);
    const label = `${row.what}, ${money(old.amount)} on ${fmtSetFor(old.date, today)}`;
    if (!diffs.length) return noChange(`${label} already has ${(Object.keys(change) as (keyof typeof old)[]).map((k) => `${k} ${(show[k] as (v: unknown) => string)(next[k])}`).join(", ")}.`);
    const line = diffs.map((k) => `${k} ${(show[k] as (v: unknown) => string)(old[k])} → ${(show[k] as (v: unknown) => string)(next[k])}`).join(", ");

    const plain = `Change ${label}: ${line}?`;
    const question = why.length ? `${why.join(" ")} ${plain}` : diffs.includes("amount") && next.amount > LARGE ? plain : null;
    const gate = confirmGate(input, "update_spending", question, { id: row.id, old, next }, plain);
    if (gate) return gate;

    const out = await rpc(db, "update_spending", {
      p_id: row.id, p_date: next.date, p_amount: next.amount, p_what: next.what, p_category: next.category, p_note: row.note, p_tool: UPDATE_SPENDING_TOOL,
    });
    if (out?.status === "not_found") return refused(`${label} was removed meanwhile. Nothing was changed.`, "not_found");
    if (out?.status !== "saved" || !out.row) throw new Error("update_spending failed");
    const saved = out.row as unknown as SpendRow;
    return {
      status: "saved",
      receipt: {
        summary: `Changed spending: ${label}: ${line}.`,
        table: "spending",
        row_id: String(saved.id),
        logical_date: String(saved.logical_date),
        action_id: out.action_id ?? null,
        changes: Object.fromEntries(diffs.map((k) => [k, { from: old[k], to: next[k] }])),
        amount: Number(saved.amount),
        what: String(saved.what),
        category: String(saved.category),
      },
    };
  },
};

type Summary = ReturnType<typeof monthSummary>;

/** A period's numbers, or "no entries" when nothing was logged in it. */
function period(s: Summary, from: string, to: string, label: string) {
  if (!s.count) return { data: { label, from, to, total: "no entries" }, text: `${label}: no entries.` };
  return {
    data: { label, from, to, total: s.total, entries: s.count, categories: s.categories.map((c) => ({ category: c.category, amount: c.amount })) },
    text: `${label}: ${money(s.total)} across ${s.count} ${s.count === 1 ? "entry" : "entries"} (${s.categories.map((c) => `${c.category} ${money(c.amount)}`).join(", ")}).`,
  };
}

const spendingTotals: ConnectorTool = {
  name: "spending_totals",
  title: "Spending totals",
  description:
    "The owner's logged spending from TALOS Spending, totalled by category: this calendar month so far and the owner's rolling window (the last 30 days unless they changed it), both through today, counting nothing before the day the owner's Spending counts from. " +
    "Everything in the Spending tab, including rows the owner added there from a bank transaction; no bank data is read. A period with nothing logged says \"no entries\". Report the numbers as returned; no advice or judgments.",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: { type: "object", additionalProperties: false, properties: {} },

  async run(db, _input, { now }) {
    const [today, win] = await Promise.all([ownerToday(db, now), loadSpendingWindow(db)]);
    if (!win) throw new Error("couldn't read the spending window");
    const month = monthOf(today);
    const monthStart = `${month}-01` < win.since ? win.since : `${month}-01`;
    const from = [monthStart, rollingStart(today, win.days, win.since)].sort()[0];
    const [{ data, error }, list] = await Promise.all([
      db.from("spending").select("id, logical_date, created_at, amount, what, category").is("deleted_at", null).gte("logical_date", from).lte("logical_date", today),
      categoriesOf(db),
    ]);
    if (error || !data) throw new Error("couldn't read spending");
    const all: Spend[] = data.map((r) => ({
      id: r.id, date: r.logical_date, time: r.created_at, amount: Number(r.amount), what: r.what, category: shownCategory(list, r.category), note: null,
    }));

    const order = list.map((c) => c.name);
    const m = period(monthSummary(all, month, today, win.since, order), monthStart, today, monthLabel(month));
    const roll = rollingSummary(all, today, win.days, win.since, order);
    const r = period(roll, roll.from, today, `Last ${win.days} ${win.days === 1 ? "day" : "days"}`);
    return { status: "ok", data: { today, counting_from: win.since, this_month: m.data, rolling: r.data, summary: `${m.text} ${r.text}` } };
  },
};

export const spendingTools: ConnectorTool[] = [logSpending, updateSpending, spendingTotals];
