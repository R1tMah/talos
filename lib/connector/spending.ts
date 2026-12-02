// The Claude connector's spending tools (spec: tmp/builders/connector-spec-v2.md, slice 2).
//
// Manual spending only: the `spending` table, which chat and the Spending tab write. Never
// the bank side of Finances (Plaid accounts, transactions, balances, Vanguard).
//
// log_spending writes through saveSpending, the function chat's log_spending uses
// (lib/agent/tools.ts), for today's logical day, with an amount the owner typed with a $.
// spending_totals reads the Spending tab's numbers: this month and the last 30 days, by
// category, from the same summaries the tab shows (lib/spending.ts), over every spending row,
// including ones the owner added from a bank transaction ("Add to spending"): the owner chose
// to count those, so the totals match the Spending tab and the weekly email. No bank data is read.

import { saveSpending } from "@/lib/agent/tools";
import { fmtDay } from "@/lib/date";
import {
  isSpendCategory, monthLabel, monthOf, monthSummary, rollingStart, rollingSummary, SPEND_CATEGORIES, SPENDING_SINCE, type Spend, type SpendCategory,
} from "@/lib/spending";
import { CONFIRM_TOKEN_PROP, confirmGate } from "./args";
import { moneyTyped } from "./food";
import type { ConnectorTool, ToolOutcome } from "./types";
import { ownerToday } from "./weight";
import { ownWords } from "./words";

export const LOG_SPENDING_TOOL = "mcp:log_spending";

const refused = (reason: string, code: string): ToolOutcome => ({ status: "refused", reason, code });
const money = (n: number) => `$${n.toFixed(2)}`;
/** Chat asks before saving more than this for one purchase (its log_spending warning). */
const LARGE = 1000;

const logSpending: ConnectorTool = {
  name: "log_spending",
  title: "Log spending",
  description:
    "Logs money the owner spent to TALOS Spending, for today's logical day (days start at 4am). One call per purchase. " +
    "amount is only an amount the owner typed with a $ ('$12', '$14.50'); what is what they bought, copied from their words; " +
    "category is the closest of the fixed ones ('Other' if none fits). Food they ate with a price goes through log_food's price instead. " +
    "The result is saved (with a receipt), needs_input (ask its question; call again with confirmed true and the question's confirm_token only if they say yes), or refused (say why).",
  annotations: { readOnlyHint: false, destructiveHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["amount", "what", "source_text"],
    properties: {
      amount: { type: "number", exclusiveMinimum: 0, description: "Dollars the owner typed with a $, e.g. 14.5 for '$14.50'." },
      what: { type: "string", description: "What they bought or paid for, copied exactly from their words, without the amount." },
      category: { type: "string", enum: [...SPEND_CATEGORIES], description: "The closest category. Defaults to Other." },
      confirmed: { type: "boolean", description: "True only after the owner said yes to a question this tool asked." },
      confirm_token: CONFIRM_TOKEN_PROP,
      source_text: { type: "string", description: "Every message the owner sent about this purchase, exactly as written, in order, one per line." },
    },
  },

  async run(db, input, { now }) {
    const text = typeof input.source_text === "string" ? input.source_text : "";
    if (!text.trim()) return refused("source_text is required: pass the owner's exact words.", "missing_source_text");
    const amount = input.amount;
    if (amount == null) return { status: "needs_input", question: "How much was it? Type it with a $ (\"$12\")." };
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) return refused("amount must be a number more than 0.", "bad_input");
    if (!moneyTyped(amount, text)) {
      return refused(`The owner didn't write $${amount}, so it can't be logged. An amount is written with a $.`, "not_in_source_text");
    }
    if (typeof input.what !== "string" || !input.what.trim()) return { status: "needs_input", question: "What was it for?" };
    const what = ownWords(input.what.trim(), text);
    if (!what) return refused(`"${input.what}" isn't in the owner's words, so it can't be what was bought.`, "not_in_source_text");
    if (input.category != null && !isSpendCategory(input.category)) return refused(`category must be one of: ${SPEND_CATEGORIES.join(", ")}.`, "bad_input");
    const category: SpendCategory = (input.category as SpendCategory | undefined) ?? "Other";
    const cents = Math.round(amount * 100) / 100;
    const gate = confirmGate(input, "log_spending", cents > LARGE ? `Log ${money(cents)} for ${what}?` : null);
    if (gate) return gate;

    const date = await ownerToday(db, now);
    const out = await saveSpending(db, { date, amount: cents, what, category }, LOG_SPENDING_TOOL);
    if (out?.status !== "saved" || !out.row) throw new Error("log_spending failed");
    const row = out.row;
    return {
      status: "saved",
      receipt: {
        summary: `Spent ${money(Number(row.amount))}, ${String(row.what)} (${String(row.category)}), ${fmtDay(String(row.logical_date))}.`,
        table: "spending",
        row_id: String(row.id),
        logical_date: String(row.logical_date),
        action_id: out.action_id ?? null,
        amount: Number(row.amount),
        what: String(row.what),
        category: String(row.category),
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
    "The owner's logged spending from TALOS Spending, totalled by category: this calendar month so far and the last 30 days (both through today). " +
    "Everything in the Spending tab, including rows the owner added there from a bank transaction; no bank data is read. A period with nothing logged says \"no entries\". Report the numbers as returned; no advice or judgments.",
  annotations: { readOnlyHint: true, destructiveHint: false },
  inputSchema: { type: "object", additionalProperties: false, properties: {} },

  async run(db, _input, { now }) {
    const today = await ownerToday(db, now);
    const month = monthOf(today);
    const monthStart = `${month}-01` < SPENDING_SINCE ? SPENDING_SINCE : `${month}-01`;
    const from = [monthStart, rollingStart(today)].sort()[0];
    const { data, error } = await db.from("spending").select("id, logical_date, created_at, amount, what, category")
      .is("deleted_at", null).gte("logical_date", from).lte("logical_date", today);
    if (error || !data) throw new Error("couldn't read spending");
    const all: Spend[] = data.map((r) => ({
      id: r.id, date: r.logical_date, time: r.created_at, amount: Number(r.amount), what: r.what,
      category: isSpendCategory(r.category) ? r.category : "Other", note: null,
    }));

    const m = period(monthSummary(all, month, today), monthStart, today, monthLabel(month));
    const roll = rollingSummary(all, today);
    const r = period(roll, roll.from, today, "Last 30 days");
    return { status: "ok", data: { today, this_month: m.data, last_30_days: r.data, summary: `${m.text} ${r.text}` } };
  },
};

export const spendingTools: ConnectorTool[] = [logSpending, spendingTotals];
