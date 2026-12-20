"use client";

import { useState } from "react";
import { DataTable } from "@/components/DataTable";
import { FoodCatalogSheet } from "@/components/FoodCatalogSheet";
import type { CatalogFood } from "@/lib/foodCatalog/CatalogFood";
import { DayPicker } from "@/components/DayPicker";
import { ExportButton } from "@/components/ExportButton";
import { ArchiveButton, ArchivedBar } from "@/components/TabArchive";
import { FormSheet, Sheet, type Field } from "@/components/FormSheet";
import { IconCamera, IconChevron } from "@/components/Icons";
import { LabelCameraInput } from "@/components/LabelCameraInput";
import { useAiOff } from "@/lib/ai/useAiOff";
import { LabelScanSheet, type LabelLog } from "@/components/LabelScanSheet";
import { IngredientsSheet, itemsSummary, LogMealSheet, MealSheet } from "@/components/MealSheets";
import { PageSkeleton } from "@/components/Skeleton";
import { SummaryStrip } from "@/components/StatCard";
import { Fab, ScreenHeader, SectionTitle, Tag } from "@/components/ui";
import { addDays, fmtDay, fmtDow, fmtNum, fromISO, logicalToday, weekStart } from "@/lib/date";
import {
  nutritionApi, useNutritionData, type Food, type FoodInput, type FoodSource, type LogEntry, type Macros, type Meal, type MealInput,
  type MealItem, type SpendChoice, type WriteResult,
} from "@/lib/nutritionData";
import { servingTotals } from "@/lib/labelScan/servingTotals";
import { splitServing } from "@/lib/labelScan/splitServing";
import { linkOptions, mealSpend, NO_MEAL, pickByName, priceToOffer } from "@/lib/savedSpendLinks";

export type NutritionView = "log" | "meals" | "foods";

const TITLES: Record<NutritionView, string> = { log: "Food log", meals: "Saved meals", foods: "Foods" };

const MACROS: Field[] = [
  { name: "cal", label: "Calories", type: "number", optional: true },
  { name: "p", label: "Protein (g)", type: "number", optional: true },
];

const TYPED_FIELDS: Field[] = [{ name: "name", label: "Food", full: true }, ...MACROS, { name: "date", label: "Date", type: "date" }];

const PORTION_FIELDS: Field[] = [
  { name: "portions", label: "Portions", type: "number" },
  { name: "date", label: "Date", type: "date" },
];

// With saved spendings, a meal can link to one: logging either logs both, and the link
// takes the place of the price (a linked saved spending with no amount takes the price).
const mealFields = (spends: SpendChoice[]): Field[] => [
  { name: "name", label: "Name", full: true },
  { name: "aliases", label: "Aliases", full: true, placeholder: "Comma separated, e.g. flatbread dinner" },
  { name: "unit", label: "One portion is", placeholder: "serving, oz, scoop" },
  ...MACROS,
  {
    name: "price", label: spends.length ? "Price ($ per portion, if no saved spending)" : "Price ($ per portion)", type: "number", optional: true,
    placeholder: "Optional: logging it adds spending",
  },
  ...(spends.length ? [{ name: "spend", label: "Also logs saved spending", type: "select", options: linkOptions(spends.map((x) => x.name)), full: true } as Field] : []),
];

const FOOD_FIELDS: Field[] = [
  { name: "name", label: "Name", full: true },
  { name: "aliases", label: "Aliases", full: true, placeholder: "Comma separated" },
  { name: "amount", label: "Serving amount", type: "number" },
  { name: "unit", label: "Serving unit", placeholder: "serving, oz, g" },
  ...MACROS,
];

const SOURCE_LABEL: Record<FoodSource, string> = { typed: "typed", saved_meal: "saved meal", photo_estimate: "estimate" };

const pct = (v: number, t: number) => `${Math.min(100, t ? (v / t) * 100 : 0)}%`;
const grams = (n: number | null) => (n == null ? "–" : Number.isInteger(n) ? String(n) : n.toFixed(1));

/** "(450 left)" toward a target, or "(120 over)" past it. Numbers only, no judgment. */
function remaining(total: number, target: number, fmt: (n: number) => string, unit = "") {
  const diff = Math.round((target - total) * 10) / 10;
  return diff >= 0 ? `(${fmt(diff)}${unit} left)` : `(${fmt(-diff)}${unit} over)`;
}
const portionText = (e: { portions: number | null; unit: string | null }) =>
  e.portions == null ? "" : `${grams(e.portions)} ${e.unit ?? "serving"}`;

// ---- Validation (shapes only; the database does all macro math) ----------------

const bad = (v: unknown) => v == null || typeof v !== "number" || !Number.isFinite(v);

function checkMacros(v: Record<string, unknown>) {
  if (bad(v.cal)) return "Calories are required.";
  if (bad(v.p)) return "Protein is required.";
  if ((v.cal as number) < 0 || (v.p as number) < 0) return "Values can't be negative.";
  return null;
}

const checkTyped = (v: Record<string, unknown>) =>
  !String(v.name ?? "").trim() ? "Food is required." : !v.date ? "Date is required." : checkMacros(v);

const checkPortions = (v: Record<string, unknown>) =>
  bad(v.portions) || (v.portions as number) <= 0 ? "Portions must be more than 0." : !v.date ? "Date is required." : null;

const checkMeal = (v: Record<string, unknown>) =>
  !String(v.name ?? "").trim()
    ? "Name is required."
    : v.price != null && (bad(v.price) || (v.price as number) <= 0)
      ? "Price must be more than 0, or left empty."
      : checkMacros(v);

const macrosOf = (v: Record<string, unknown>): Macros => ({
  cal: Math.round(v.cal as number),
  p: v.p as number,
});

const checkFood = (v: Record<string, unknown>) =>
  !String(v.name ?? "").trim()
    ? "Name is required."
    : bad(v.amount) || (v.amount as number) <= 0
      ? "Serving amount must be more than 0."
      : checkMacros(v);

const foodOf = (v: Record<string, unknown>): FoodInput => ({
  name: String(v.name).trim(),
  aliases: String(v.aliases ?? "").split(",").map((a) => a.trim()).filter(Boolean),
  amount: v.amount as number,
  unit: String(v.unit ?? "").trim() || "serving",
  ...macrosOf(v),
});

const mealOf = (v: Record<string, unknown>): MealInput => ({
  name: String(v.name).trim(),
  aliases: String(v.aliases ?? "").split(",").map((a) => a.trim()).filter(Boolean),
  unit: String(v.unit ?? "").trim() || "serving",
  price: v.price == null ? null : Math.round((v.price as number) * 100) / 100,
  ...macrosOf(v),
});

const money = (n: number) => `$${n.toFixed(2)}`;

type SheetState =
  | { kind: "choose" }
  | { kind: "catalog"; food: CatalogFood }
  | { kind: "typed"; row?: LogEntry; recent?: LogEntry }
  | { kind: "label"; file: File }
  | { kind: "portions"; row: LogEntry }
  | { kind: "logMeal"; meal?: Meal }
  | { kind: "spendAmount"; meal: Meal; log: (each: number) => void }
  | { kind: "priceOffer"; row?: Meal; values: Record<string, unknown>; spend: string; price: number }
  | { kind: "logFood"; food: Food }
  | { kind: "mealHub"; meal: Meal }
  | { kind: "ingredients"; meal: Meal }
  | { kind: "meal"; row?: Meal }
  | { kind: "food"; row?: Food };

/** One of Nutrition's three screens: the food log, saved meals or foods. They share one set of data and sheets. */
export function NutritionScreen({ view }: { view: NutritionView }) {
  const today = logicalToday();
  const [date, setDate] = useState(today);
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const { data, failed, reload } = useNutritionData(date, view === "log");
  // The label scan reads the photo with Claude: not while the user's AI is off.
  const aiOff = useAiOff() === true;

  /** Runs a write, reloads, and reports anything other than a save in plain words. */
  const run = async (write: Promise<WriteResult>, ok?: string) => {
    setNotice(null);
    const r = await write;
    if (r.status === "saved") setNotice(ok ? { text: ok, ok: true } : null);
    else if (r.status === "conflict") setNotice({ text: `A ${r.kind === "food" ? "food" : "saved meal"} named "${r.name}" already exists.`, ok: false });
    else if (r.status === "in_use")
      setNotice({ text: `Used in ${r.meals.join(", ")}. Remove it from ${r.meals.length === 1 ? "that meal" : "those meals"} first.`, ok: false });
    else setNotice({ text: "Failed", ok: false });
    await reload();
  };

  if (!data) {
    return failed ? (
      <main className="screen">
        <ScreenHeader title={TITLES[view]} back="/tabs" />
        <p role="alert" className="muted">
          Failed.{" "}
          <button type="button" className="btn btn-sm" onClick={reload}>
            Retry
          </button>
        </p>
      </main>
    ) : (
      <PageSkeleton />
    );
  }

  const { entries, days, targets, meals, foods, spends, recent } = data;

  /**
   * Saves the meal's details, and its saved-spending link when that changed: one write as far
   * as Undo goes. Linking a saved spending with no amount to a meal with a price first offers
   * the price as its amount.
   */
  const saveMeal = async (row: Meal | undefined, v: Record<string, unknown>, usePrice?: boolean) => {
    const input = mealOf(v);
    const picked = pickByName(spends, v.spend);
    const linkChanged = spends.length > 0 && (picked?.id ?? null) !== (row?.spend?.id ?? null);
    if (linkChanged && picked && usePrice === undefined && priceToOffer(picked.amount, input.price) != null) {
      setSheet({ kind: "priceOffer", row, values: v, spend: picked.name, price: input.price! });
      return;
    }
    setSheet(null);
    const r = await nutritionApi.saveMealWithLink(row?.id ?? null, input, linkChanged ? { spend: picked, usePrice: usePrice === true } : undefined);
    if (r.status === "link_failed") {
      setNotice({ text: `Saved ${input.name}, but its saved spending link didn't change.`, ok: false });
      await reload();
    } else await run(Promise.resolve(r));
  };

  /**
   * Logs a meal; one linked to a saved spending with no amount asks for the amount first.
   * `each` is that amount, and `spendFor` the saved spending it was asked for: if the link
   * has moved since, nothing is written.
   */
  const logMeal = async (meal: Meal, portions: number, d: string, minus: MealItem[], extra: MealItem[], each?: number, spendFor?: string | null) => {
    const s = mealSpend(meal, portions, each);
    if (s?.kind === "ask") {
      const id = meal.spend?.id ?? null;
      setSheet({ kind: "spendAmount", meal, log: (x) => void logMeal(meal, portions, d, minus, extra, x, id) });
      return;
    }
    setSheet(null);
    // Extras (more of an ingredient, or a food not in the meal) are their own entries, each with its own Undo.
    const more = extra.length ? ` Plus ${extra.map((x) => `${grams(x.servings)}× ${foodById.get(x.foodId)?.name ?? "food"}`).join(", ")}.` : "";
    const r = await nutritionApi.logMeal(d, meal.id, portions, minus, each, spendFor ?? meal.spend?.id);
    if (r.status === "link_changed") {
      setNotice({ text: `${meal.name}'s saved spending changed since, so nothing was logged. Log it again.`, ok: false });
      await reload();
      return;
    }
    if (r.status === "missing_amount") {
      await reload();
      setSheet({ kind: "spendAmount", meal, log: (x) => void logMeal(meal, portions, d, minus, extra, x, r.spendId) });
      return;
    }
    // Nothing logged (the meal was deleted meanwhile, say): its extras aren't logged either.
    if (r.status !== "saved") return void (await run(Promise.resolve(r)));
    // What was spent comes from what the database wrote, not from this screen's copy of the link.
    const spent = r.status !== "saved" ? ""
      : r.spent ? ` Added ${money(r.spent.amount)} to spending (${r.spent.what}).`
      : r.spendMissing ? ` No spending logged: ${r.spendMissing} has no amount now.` : "";
    await run(Promise.resolve(r), `Logged ${meal.name} to ${fmtDay(d)}.${more}${spent}`);
    for (const x of extra) {
      const r = await nutritionApi.logFood(d, x.foodId, x.servings);
      if (r.status !== "saved") setNotice({ text: `Logged ${meal.name}, but not the extra ${foodById.get(x.foodId)?.name ?? "food"}.`, ok: false });
    }
    if (extra.length) await reload();
  };
  /**
   * Logs a confirmed label. Saved to foods, it's logged from the new food, so the entry
   * keeps its servings; else as a one-off with the totals. If the name is taken, it's
   * still logged, as a one-off, and the notice says it wasn't saved.
   */
  const logLabel = async (l: LabelLog, catalogEstimate = false) => {
    setSheet(null);
    const per = { cal: Math.round(l.calories), p: l.protein_g };
    const done = `Logged ${l.name} to ${fmtDay(l.date)}.`;
    const log = catalogEstimate ? nutritionApi.logCatalogEstimate : nutritionApi.logTyped;
    if (l.save) {
      const saved = await nutritionApi.saveFood({ name: l.name, aliases: [], ...splitServing(l.servingSize), ...per });
      if (saved.status === "saved" && saved.id) return void (await run(nutritionApi.logFood(l.date, saved.id, l.servings), `${done} Saved to foods.`));
      const t = servingTotals(l, l.servings);
      const r = await log(l.date, l.name, { cal: t.calories, p: t.protein_g });
      await run(Promise.resolve(r), done);
      if (r.status === "saved") setNotice({ text: `${done} Not saved to foods: ${saved.status === "conflict" ? `"${saved.name}" already exists.` : "saving failed."}`, ok: false });
      return;
    }
    const t = servingTotals(l, l.servings);
    await run(log(l.date, l.name, { cal: t.calories, p: t.protein_g }), done);
  };
  const foodById = new Map(foods.map((f) => [f.id, f]));
  const usedIn = (f: Food) => meals.filter((m) => m.items.some((i) => i.foodId === f.id)).length;
  const day = days.find((d) => d.date === date);
  const loggedDays = new Set(days.map((d) => d.date));
  const ws = weekStart(date);

  // Week of the selected day, Monday through today at the latest; only logged days count.
  const weekEnd = addDays(ws, 6) < today ? addDays(ws, 6) : today;
  const weekRows = days.filter((d) => d.date >= ws && d.date <= weekEnd);
  const weekTotal = weekRows.reduce((a, d) => a + d.cal, 0);
  const weekProtein = weekRows.reduce((a, d) => a + d.p, 0);
  const weekLen = Math.round((fromISO(weekEnd).getTime() - fromISO(ws).getTime()) / 86400000) + 1;
  const isThisWeek = ws === weekStart(today);


  return (
    <main className="screen">
      <ScreenHeader title={TITLES[view]} back="/tabs" right={<><ExportButton tab="nutrition" /><ArchiveButton tab="nutrition" /></>} />
      <ArchivedBar tab="nutrition" />
      {notice && (
        <p role={notice.ok ? "status" : "alert"} style={{ color: notice.ok ? "var(--text-2)" : "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
          {notice.text}
        </p>
      )}

      {view === "log" && (
        <>
          <DayPicker date={date} today={today} onChange={setDate} has={loggedDays} />

          <div className="card pad macros">
            <div className="grid-2" style={{ gap: "var(--s-4)" }}>
              <div>
                <div className="macro-head">
                  <span className="label">
                    Calories <span className="faint num">{remaining(day?.cal ?? 0, targets.cal, fmtNum)}</span>
                  </span>
                </div>
                <div className="macro-big num">
                  {fmtNum(day?.cal ?? 0)} <small>/ {fmtNum(targets.cal)}</small>
                </div>
                <div className="meter" style={{ marginTop: 8 }}>
                  <div style={{ width: pct(day?.cal ?? 0, targets.cal) }} />
                </div>
              </div>
              <div>
                <div className="macro-head">
                  <span className="label">
                    Protein <span className="faint num">{remaining(day?.p ?? 0, targets.p, grams, " g")}</span>
                  </span>
                </div>
                <div className="macro-big num">
                  {grams(day?.p ?? 0)} <small>/ {targets.p} g</small>
                </div>
                <div className="meter" style={{ marginTop: 8 }}>
                  <div style={{ width: pct(day?.p ?? 0, targets.p) }} />
                </div>
              </div>
            </div>
          </div>

          <SummaryStrip
            grid
            items={[
              { label: isThisWeek ? "Week so far" : `Week of ${fmtDay(ws)}`, value: fmtNum(weekTotal), unit: "kcal" },
              { label: "Days logged", value: weekRows.length, sub: `of ${weekLen}` },
              { label: "Daily avg", value: weekRows.length ? fmtNum(weekTotal / weekRows.length) : "–", unit: "kcal" },
              // Same rule as calories: only days with entries count (missing is not zero).
              { label: "Avg protein", value: weekRows.length ? grams(Math.round((weekProtein / weekRows.length) * 10) / 10) : "–", unit: "g" },
            ]}
          />

          <SectionTitle>
            {date === today ? "Today" : `${fmtDow(date)} ${fmtDay(date)}`}, {entries.length} entries
          </SectionTitle>
          <DataTable
            rows={entries}
            empty="Nothing logged this day."
            onAdd={() => setSheet({ kind: "choose" })}
            onRowClick={(r) => setSheet(r.portions != null ? { kind: "portions", row: r } : { kind: "typed", row: r })}
            onDelete={(r) => run(nutritionApi.removeEntry(r.id))}
            columns={[
              {
                key: "name", label: "Food", width: "1fr",
                render: (r) => (
                  <>
                    <div className="cell-main">{r.name}</div>
                    <div style={{ marginTop: 3, display: "flex", gap: 6, alignItems: "center" }}>
                      <Tag>{r.source === "typed" && r.portions != null ? "food" : SOURCE_LABEL[r.source]}</Tag>
                      {r.portions != null && <span className="faint num">× {portionText(r)}</span>}
                    </div>
                  </>
                ),
              },
              { key: "cal", label: "kcal", width: "48px", align: "right", render: (r) => fmtNum(r.cal) },
              { key: "p", label: "P", width: "40px", align: "right", render: (r) => <span className="muted">{grams(r.p)}</span> },
            ]}
          />

          {days.length > 0 && (
            <details className="card archived-acc">
              <summary>
                <span className="label">Logged days ({days.length})</span>
                <IconChevron />
              </summary>
              {days.map((d) => (
                <button
                  key={d.date}
                  type="button"
                  className="row"
                  aria-current={d.date === date ? "date" : undefined}
                  onClick={() => {
                    setDate(d.date);
                    // Back up to that day's totals and entries.
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  <span className="row-label" style={d.date === date ? { color: "var(--accent)", fontWeight: 600 } : undefined}>
                    {fmtDow(d.date)} {fmtDay(d.date)}
                  </span>
                  <span className="num" style={{ fontSize: "var(--t-sm)" }}>
                    {fmtNum(d.cal)} <span className="faint">/ {fmtNum(d.calTarget)}</span>
                  </span>
                  <span className="num muted" style={{ fontSize: "var(--t-sm)", minWidth: 44, textAlign: "right" }}>{grams(d.p)} g</span>
                </button>
              ))}
            </details>
          )}
        </>
      )}

      {view === "meals" && (
        <DataTable
          rows={meals}
          empty="No saved meals."
          onAdd={() => setSheet({ kind: "meal" })}
          onRowClick={(r) => setSheet({ kind: "mealHub", meal: r })}
          onDelete={(r) => run(nutritionApi.removeMeal(r.id))}
          columns={[
            {
              key: "name", label: "Meal", width: "1fr",
              render: (r) => (
                <>
                  <div className="cell-main">{r.name}</div>
                  <div className="cell-sub">
                    per {r.unit}
                    {r.spend ? ` · + ${r.spend.name}${r.spend.amount != null ? ` ${money(r.spend.amount)}` : ""}` : r.price != null && ` · ${money(r.price)}`}
                    {r.aliases.length > 0 && ` · ${r.aliases.join(", ")}`}
                  </div>
                  {r.items.length > 0 && <div className="ing-summary">{itemsSummary(r.items, foodById)}</div>}
                </>
              ),
            },
            { key: "cal", label: "kcal", width: "44px", align: "right", render: (r) => r.cal },
            { key: "p", label: "P", width: "36px", align: "right", render: (r) => <span className="muted">{grams(r.p)}</span> },
            {
              key: "log", label: "", width: "52px", align: "right",
              render: (r) => (
                <button
                  type="button"
                  className="btn btn-sm"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSheet({ kind: "logMeal", meal: r });
                  }}
                >
                  Log
                </button>
              ),
            },
          ]}
        />
      )}

      {view === "foods" && (
        <DataTable
          rows={foods}
          empty="No foods."
          onAdd={() => setSheet({ kind: "food" })}
          onRowClick={(r) => setSheet({ kind: "food", row: r })}
          onDelete={(r) => run(nutritionApi.removeFood(r.id))}
          columns={[
            {
              key: "name", label: "Food", width: "1fr",
              render: (r) => {
                const n = usedIn(r);
                return (
                  <>
                    <div className="cell-main">{r.name}</div>
                    <div className="cell-sub">
                      per {grams(r.amount)} {r.unit}
                      {n > 0 && ` · in ${n} meal${n === 1 ? "" : "s"}`}
                    </div>
                  </>
                );
              },
            },
            { key: "cal", label: "kcal", width: "44px", align: "right", render: (r) => r.cal },
            { key: "p", label: "P", width: "40px", align: "right", render: (r) => <span className="muted">{grams(r.p)}</span> },
            {
              key: "log", label: "", width: "52px", align: "right",
              render: (r) => (
                <button
                  type="button"
                  className="btn btn-sm"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSheet({ kind: "logFood", food: r });
                  }}
                >
                  Log
                </button>
              ),
            },
          ]}
        />
      )}

      {view === "log" && !aiOff && (
        <LabelCameraInput className="fab fab-camera" label="Scan a nutrition label" onPhoto={(file) => setSheet({ kind: "label", file })}>
          <IconCamera size={22} />
        </LabelCameraInput>
      )}
      <Fab
        onClick={() =>
          setSheet(view === "meals" ? { kind: "meal" } : view === "foods" ? { kind: "food" } : { kind: "choose" })
        }
      />

      {sheet?.kind === "choose" && (
        <FoodCatalogSheet
          foods={foods}
          recent={recent}
          hasMeals={meals.length > 0}
          onClose={() => setSheet(null)}
          onManual={() => setSheet({ kind: "typed" })}
          onMeal={() => setSheet({ kind: "logMeal" })}
          onSaved={(food) => setSheet({ kind: "logFood", food })}
          onRecent={(entry) => setSheet({ kind: "typed", recent: entry })}
          onCatalog={(food) => setSheet({ kind: "catalog", food })}
        />
      )}

      {sheet?.kind === "catalog" && (
        <FormSheet
          title={`Review food · ${sheet.food.source}`}
          fields={[
            { name: "name", label: "Food", full: true },
            { name: "servingSize", label: "Serving size", full: true },
            { name: "cal", label: `Calories per serving (${sheet.food.basis})`, type: "number", optional: true, step: "any" },
            { name: "p", label: "Protein (g) per serving", type: "number", optional: true, step: "any" },
            { name: "portions", label: "Servings eaten", type: "number", step: "any" },
            { name: "date", label: "Date", type: "date" },
            { name: "save", label: "Save to your foods", type: "toggle" },
          ]}
          initial={{
            name: [sheet.food.brand, sheet.food.name].filter(Boolean).join(" · "),
            servingSize: sheet.food.servingSize,
            cal: sheet.food.calories,
            p: sheet.food.protein_g,
            portions: 1,
            date,
          }}
          validate={(v) => checkTyped(v) ?? checkPortions(v) ?? (!v.servingSize ? "Serving size is required." : null)}
          submitLabel="Log food"
          onClose={() => setSheet({ kind: "choose" })}
          onSubmit={(v) => void logLabel({
            name: String(v.name),
            date: String(v.date),
            servingSize: String(v.servingSize),
            calories: Number(v.cal),
            protein_g: Number(v.p),
            servings: Number(v.portions),
            save: Boolean(v.save),
          }, sheet.food.basis === "Generic USDA estimate" && v.cal === sheet.food.calories && v.p === sheet.food.protein_g)}
        />
      )}

      {sheet?.kind === "typed" && (
        <FormSheet
          title={sheet.row ? "Edit entry" : "Add food"}
          fields={TYPED_FIELDS}
          confirm={!!sheet.row}
          validate={checkTyped}
          initial={sheet.row ? { ...sheet.row } : { ...sheet.recent, date }}
          onClose={() => setSheet(null)}
          onDelete={sheet.row ? () => (run(nutritionApi.removeEntry(sheet.row!.id)), setSheet(null)) : undefined}
          onSubmit={(v) => {
            const name = String(v.name).trim();
            const d = v.date as string;
            if (sheet.row) run(nutritionApi.updateTyped(sheet.row.id, d, name, macrosOf(v)));
            else run(nutritionApi.logTyped(d, name, macrosOf(v)));
            setSheet(null);
          }}
        />
      )}

      {sheet?.kind === "label" && (
        <LabelScanSheet
          file={sheet.file}
          initialDate={date}
          onClose={() => setSheet(null)}
          onByHand={() => setSheet({ kind: "typed" })}
          onLog={(l) => void logLabel(l)}
        />
      )}

      {sheet?.kind === "logFood" && (
        <FormSheet
          title={`Log ${sheet.food.name}`}
          fields={PORTION_FIELDS.map((f) =>
            f.name === "portions" ? { ...f, label: `Servings (${grams(sheet.food.amount)} ${sheet.food.unit} each)` } : f,
          )}
          validate={checkPortions}
          initial={{ portions: 1, date }}
          onClose={() => setSheet(null)}
          onSubmit={(v) => {
            const d = v.date as string;
            run(nutritionApi.logFood(d, sheet.food.id, v.portions as number), `Logged ${sheet.food.name} to ${fmtDay(d)}.`);
            setSheet(null);
          }}
        />
      )}

      {sheet?.kind === "portions" && (
        <FormSheet
          title={sheet.row.name}
          fields={PORTION_FIELDS.map((f) => (f.name === "portions" ? { ...f, label: `Portions (${sheet.row.unit ?? "serving"})` } : f))}
          confirm
          validate={checkPortions}
          initial={{ portions: sheet.row.portions, date: sheet.row.date }}
          onClose={() => setSheet(null)}
          onDelete={() => (run(nutritionApi.removeEntry(sheet.row.id)), setSheet(null))}
          onSubmit={(v) => {
            run(nutritionApi.setPortions(sheet.row.id, v.date as string, v.portions as number));
            setSheet(null);
          }}
        />
      )}

      {sheet?.kind === "logMeal" && (
        <LogMealSheet
          meals={meals}
          foods={foodById}
          initialMealId={sheet.meal?.id}
          initialDate={date}
          onClose={() => setSheet(null)}
          onLog={(mealId, portions, d, minus, extra) => void logMeal(meals.find((m) => m.id === mealId)!, portions, d, minus, extra)}
        />
      )}

      {sheet?.kind === "priceOffer" && (
        <Sheet title="Use the meal's price?" onClose={() => setSheet(null)}>
          <p className="muted" style={{ margin: 0 }}>
            {sheet.spend} has no amount. Linked, it&apos;s this meal&apos;s price instead of {money(sheet.price)}. Use {money(sheet.price)} as its amount, or ask each time?
          </p>
          <div className="sheet-actions">
            <button type="button" className="btn" onClick={() => void saveMeal(sheet.row, sheet.values, false)}>Ask each time</button>
            <button type="button" className="btn btn-primary" onClick={() => void saveMeal(sheet.row, sheet.values, true)}>Use {money(sheet.price)}</button>
          </div>
        </Sheet>
      )}

      {sheet?.kind === "spendAmount" && (
        <FormSheet
          title={`${sheet.meal.spend?.name ?? "Spending"}: how much?`}
          fields={[{ name: "amount", label: "Amount ($ per portion)", type: "number", step: "0.01", full: true }]}
          validate={(v) => (typeof v.amount === "number" && Number.isFinite(v.amount) && Math.round(v.amount * 100) > 0 ? null : "Amount must be at least $0.01.")}
          initial={{ amount: "" }}
          onClose={() => setSheet(null)}
          onSubmit={(v) => sheet.log(Math.round((v.amount as number) * 100) / 100)}
        />
      )}

      {sheet?.kind === "mealHub" && (
        <MealSheet
          meal={sheet.meal}
          foods={foodById}
          onClose={() => setSheet(null)}
          onEditDetails={() => setSheet({ kind: "meal", row: sheet.meal })}
          onEditIngredients={() => setSheet({ kind: "ingredients", meal: sheet.meal })}
          onLog={() => setSheet({ kind: "logMeal", meal: sheet.meal })}
        />
      )}

      {sheet?.kind === "ingredients" && (
        <IngredientsSheet
          meal={sheet.meal}
          foods={foods}
          onClose={() => setSheet(null)}
          onSave={(items) => {
            run(nutritionApi.setMealItems(sheet.meal.id, items), `Saved ingredients for ${sheet.meal.name}.`);
            setSheet(null);
          }}
        />
      )}

      {sheet?.kind === "food" && (
        <FormSheet
          title={sheet.row ? "Edit food" : "Add food"}
          fields={FOOD_FIELDS}
          confirm={!!sheet.row}
          validate={checkFood}
          initial={sheet.row ? { ...sheet.row, aliases: sheet.row.aliases.join(", ") } : { amount: 1, unit: "serving" }}
          onClose={() => setSheet(null)}
          onDelete={sheet.row ? () => (run(nutritionApi.removeFood(sheet.row!.id)), setSheet(null)) : undefined}
          onSubmit={(v) => {
            if (sheet.row) run(nutritionApi.updateFood(sheet.row.id, foodOf(v)));
            else run(nutritionApi.saveFood(foodOf(v)));
            setSheet(null);
          }}
        />
      )}

      {sheet?.kind === "meal" && (
        <FormSheet
          title={sheet.row ? "Edit saved meal" : "Add saved meal"}
          fields={mealFields(spends)}
          confirm={!!sheet.row}
          validate={checkMeal}
          initial={
            sheet.row
              ? { ...sheet.row, aliases: sheet.row.aliases.join(", "), spend: sheet.row.spend?.name ?? NO_MEAL }
              : { unit: "serving", spend: NO_MEAL }
          }
          onClose={() => setSheet(null)}
          onDelete={sheet.row ? () => (run(nutritionApi.removeMeal(sheet.row!.id)), setSheet(null)) : undefined}
          onSubmit={(v) => void saveMeal(sheet.row, v)}
        />
      )}
    </main>
  );
}
