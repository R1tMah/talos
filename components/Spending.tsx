"use client";

// Finances > Spending: every time the owner spends money, by hand or from chat, out of
// curiosity about where it goes. Not the bank. A calendar month at a time (current month
// first), or the last 30 days whatever months they span.

import { useState } from "react";
import { DataTable } from "@/components/DataTable";
import { FormSheet, type Field } from "@/components/FormSheet";
import { LoadFailed } from "@/components/LoadFailed";
import { IconBack, IconChevron } from "@/components/Icons";
import { SummaryStrip } from "@/components/StatCard";
import { Fab, SectionTitle, Segmented } from "@/components/ui";
import { fmtDay, logicalToday } from "@/lib/date";
import { fmtMoney } from "@/lib/finances";
import {
  categoryFor, monthOf, monthSummary, rollingSummary, shiftMonth, shownCategory, windowProblem, type Spend,
  type SpendCategoryRow,
} from "@/lib/spending";
import { ownerListField } from "@/components/ownerListField";
import { OwnerListSheet } from "@/components/OwnerListSheet";
import { useOwnerList } from "@/lib/useOwnerList";
import { useSpendingWindow } from "@/lib/useSpendingWindow";
import { saveSpendingWindow } from "@/lib/saveSpendingWindow";
import { SavedSpends, type SavedDraft } from "@/components/SavedSpends";
import { savedFromEntry } from "@/lib/savedSpendLinks";
import { spendingApi, useSpending, type SpendInput, type WriteResult } from "@/lib/spendingData";
import { monthLabel } from "@/lib/monthLabel";

/** The spending form, shared with Finances > Accounts' "add to spending" button. */
export const spendFields = (categories: SpendCategoryRow[]): Field[] => [
  { name: "amount", label: "Amount ($)", type: "number", step: "0.01" },
  { name: "what", label: "What", placeholder: "Chipotle, Uber home, textbook…", full: true },
  ownerListField("spend", categories, { name: "category", label: "Category" }),
  { name: "date", label: "Date", type: "date" },
  { name: "note", label: "Note", placeholder: "Optional", full: true },
];

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export const toSpendInput = (v: Record<string, unknown>): SpendInput => ({
  date: v.date as string,
  amount: Math.round((v.amount as number) * 100) / 100,
  what: String(v.what).trim(),
  category: String(v.category),
  note: String(v.note ?? "").trim() || null,
});

export const checkSpend = (v: Record<string, unknown>) =>
  !finite(v.amount) || v.amount <= 0 ? "Amount must be more than 0." : !String(v.what ?? "").trim() ? "Say what it was." : !v.date ? "Date is required." : null;

export function SpendingView() {
  const { rows: stored, failed, reload } = useSpending();
  const { list: categories, loaded } = useOwnerList("spend");
  const [editCategories, setEditCategories] = useState(false);
  const { window: win } = useSpendingWindow();
  const [editWindow, setEditWindow] = useState(false);
  const today = logicalToday();
  const [range, setRange] = useState<"month" | "rolling">("month");
  const [month, setMonth] = useState(() => monthOf(today));
  const [sheet, setSheet] = useState<Spend | "new" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // "Save this" on an entry: the saved-spending form, prefilled from it.
  const [draft, setDraft] = useState<SavedDraft | null>(null);

  const run = async (write: Promise<WriteResult>) => {
    setNotice(null);
    if ((await write).status !== "saved") setNotice("Couldn’t save. Check your connection and try again.");
    await reload();
  };

  if (!stored) {
    return failed ? (
      <LoadFailed message="Couldn’t load Spending." onRetry={reload} />
    ) : (
      <p className="faint">Loading…</p>
    );
  }

  // A category the list doesn't have (only if one was lost to a rename) shows and totals as Other.
  const rows = loaded ? stored.map((s) => ({ ...s, category: shownCategory(categories, s.category) })) : stored;
  const order = categories.map((c) => c.name);
  const rolling = range === "rolling";
  const last = rolling ? rollingSummary(rows, today, win.days, win.since, order) : null;
  const m = last ?? monthSummary(rows, month, today, win.since, order);
  const isNow = rolling || month === monthOf(today);
  const period = last ? `${fmtDay(last.from)} – ${fmtDay(today)}` : monthLabel(month);

  return (
    <>
      <Segmented
        options={[{ value: "month", label: "Month" }, { value: "rolling", label: `Last ${win.days} ${win.days === 1 ? "day" : "days"}` }]}
        value={range}
        onChange={setRange}
      />
      <div className="card pad" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "var(--s-2) var(--s-3)", minHeight: 44 }}>
        {rolling ? (
          <span className="label" style={{ margin: "0 auto" }}>{period}</span>
        ) : (
          <>
            <button type="button" className="icon-btn" aria-label="Previous month" disabled={month <= monthOf(win.since)} onClick={() => setMonth(shiftMonth(month, -1))}>
              <IconBack />
            </button>
            <span className="label">{period}</span>
            <button type="button" className="icon-btn" aria-label="Next month" disabled={isNow} onClick={() => setMonth(shiftMonth(month, 1))}>
              <IconChevron />
            </button>
          </>
        )}
      </div>

      <p className="faint" style={{ margin: 0, fontSize: "var(--t-sm)", display: "flex", alignItems: "center", gap: "var(--s-2)", flexWrap: "wrap" }}>
        Counting from {fmtDay(win.since)}{win.since.slice(0, 4) !== today.slice(0, 4) ? `, ${win.since.slice(0, 4)}` : ""}
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setEditWindow(true)}>Change</button>
      </p>

      <SummaryStrip
        items={[
          { label: rolling ? `Last ${win.days} ${win.days === 1 ? "day" : "days"}` : isNow ? "This month" : "Spent", value: fmtMoney(m.total), sub: `${m.count} ${m.count === 1 ? "purchase" : "purchases"}` },
          { label: "Per day", value: m.perDay == null ? "–" : fmtMoney(m.perDay), sub: last ? `over ${last.days} ${last.days === 1 ? "day" : "days"}` : isNow ? "so far" : "average" },
        ]}
      />

      {notice && (
        <p role="alert" style={{ color: "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
          {notice}
        </p>
      )}

      <SectionTitle right={<button type="button" className="btn btn-sm" onClick={() => setEditCategories(true)}>Edit categories</button>}>Where it went</SectionTitle>
      {m.categories.length > 0 && (
        <div className="card list" aria-label={`Spending by category, ${period}`}>
          {m.categories.map((c) => (
            <div key={c.category} className="row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: "var(--s-2)" }}>
                <span className="row-label">{c.category}</span>
                <span className="num">
                  {fmtMoney(c.amount)} <span className="faint">{Math.round(c.share * 100)}%</span>
                </span>
              </div>
              <div className="meter" aria-hidden>
                <div style={{ width: `${Math.max(2, c.share * 100)}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}

      <SavedSpends date={isNow ? today : null} onDone={reload} draft={draft} onDraftClose={() => setDraft(null)} />

      <SectionTitle>Purchases</SectionTitle>
      <DataTable
        rows={m.rows}
        empty={isNow ? `Nothing logged ${rolling ? `in the last ${win.days} ${win.days === 1 ? "day" : "days"}` : "this month"}. Add one, or tell chat “spent $12 on lunch”.` : "Nothing logged this month."}
        onAdd={() => setSheet("new")}
        onRowClick={(s) => setSheet(s)}
        onDelete={(s) => run(spendingApi.remove(s.id))}
        columns={[
          { key: "date", label: "Date", width: "50px", render: (s) => <span className="faint">{fmtDay(s.date)}</span> },
          {
            key: "what", label: "What", width: "1fr",
            render: (s) => (
              <>
                <div className="cell-main">{s.what}</div>
                <div className="cell-sub">{[s.category, s.note].filter(Boolean).join(" · ")}</div>
              </>
            ),
          },
          { key: "amount", label: "Amount", width: "auto", align: "right", render: (s) => <span className="num">{fmtMoney(s.amount)}</span> },
        ]}
      />
      {/* Add from anywhere on the page; the screen's bottom padding keeps it off the last row. */}
      <Fab onClick={() => setSheet("new")} label="Add purchase" />

      {editWindow && (
        <FormSheet
          title="Spending window"
          submitLabel="Save"
          fields={[
            { name: "since", label: "Count from", type: "date" },
            { name: "days", label: "Rolling view (days)", type: "number", step: "1" },
          ]}
          initial={{ since: win.since, days: win.days }}
          validate={(v) => windowProblem(v.since, v.days)}
          onClose={() => setEditWindow(false)}
          onSubmit={async (v) => {
            setEditWindow(false);
            const out = await saveSpendingWindow(String(v.since), Number(v.days));
            setNotice(out.status === "invalid" ? out.detail : out.status === "failed" ? "Couldn’t save. Check your connection and try again." : null);
          }}
        />
      )}

      {editCategories && <OwnerListSheet kind="spend" list={categories} onClose={() => setEditCategories(false)} />}

      {sheet && (
        <FormSheet
          title={sheet === "new" ? "Add purchase" : "Edit purchase"}
          fields={spendFields(categories)}
          confirm={sheet !== "new"}
          validate={checkSpend}
          initial={
            sheet === "new"
              ? { amount: "", what: "", category: categoryFor(categories, "food"), date: isNow ? today : `${month}-01`, note: "" }
              : { amount: sheet.amount, what: sheet.what, category: sheet.category, date: sheet.date, note: sheet.note ?? "" }
          }
          onClose={() => setSheet(null)}
          onDelete={sheet !== "new" ? () => (run(spendingApi.remove(sheet.id)), setSheet(null)) : undefined}
          extra={sheet !== "new" ? { label: "Save this", run: () => (setDraft(savedFromEntry(sheet)), setSheet(null)) } : undefined}
          onSubmit={(v) => {
            run(sheet === "new" ? spendingApi.log(toSpendInput(v)) : spendingApi.update(sheet.id, toSpendInput(v)));
            setSheet(null);
          }}
        />
      )}
    </>
  );
}
