"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { CatalogFood } from "@/lib/foodCatalog/CatalogFood";
import { ExportButton } from "@/components/ExportButton";
import { ArchiveButton, ArchivedBar } from "@/components/TabArchive";
import { FormSheet, Sheet, type Field, type Values } from "@/components/FormSheet";
import { useAiOff } from "@/lib/ai/useAiOff";
import { LabelScanSheet, type LabelLog } from "@/components/LabelScanSheet";
import { IngredientsSheet, LogMealSheet, MealSheet } from "@/components/MealSheets";
import { AddFoodSheet } from "@/components/nutrition/AddFoodSheet";
import { CatalogSaveSheet } from "@/components/nutrition/CatalogSaveSheet";
import { FoodLibraryView } from "@/components/nutrition/FoodLibraryView";
import { FoodLogView } from "@/components/nutrition/FoodLogView";
import { NutritionTabs } from "@/components/nutrition/NutritionTabs";
import { TrendsView } from "@/components/nutrition/TrendsView";
import { PageSkeleton } from "@/components/Skeleton";
import { LoadFailed } from "@/components/LoadFailed";
import { ScreenHeader } from "@/components/ui";
import { fmtDay, fmtNum, logicalToday, weekStart } from "@/lib/date";
import { canScanLabel } from "@/lib/nutrition/canScanLabel";
import { catalogFoodName } from "@/lib/nutrition/catalogFoodName";
import { catalogPortionUnit } from "@/lib/nutrition/catalogPortionUnit";
import { catalogServings } from "@/lib/nutrition/catalogServings";
import { catalogServingWeight } from "@/lib/nutrition/catalogServingWeight";
import { grams } from "@/lib/nutrition/grams";
import { labelFoodInput } from "@/lib/nutrition/labelFoodInput";
import { mergeMealItem } from "@/lib/nutrition/mergeMealItem";
import { quantityPreview } from "@/lib/nutrition/quantityPreview";
import { recentLibraryItems } from "@/lib/nutrition/recentLibraryItems";
import { recentOneOffs } from "@/lib/nutrition/recentOneOffs";
import { useRecentFoodLog } from "@/lib/nutrition/useRecentFoodLog";
import { entryDetails } from "@/lib/nutrition/entryDetails";
import { foodUsage } from "@/lib/nutrition/foodUsage";
import { initialDate } from "@/lib/nutrition/initialDate";
import { parseWeekParam } from "@/lib/nutrition/parseWeekParam";
import { money } from "@/lib/nutrition/money";
import { nutritionHref, type LibraryShow, type NutritionTab } from "@/lib/nutrition/nutritionHref";
import { nutritionTabOf } from "@/lib/nutrition/nutritionTabOf";
import { parseLibraryShow } from "@/lib/nutrition/parseLibraryShow";
import { reviewedCatalogFood } from "@/lib/nutrition/reviewedCatalogFood";
import { saveOrReuseFood } from "@/lib/nutrition/saveOrReuseFood";
import { showTargets } from "@/lib/nutrition/showTargets";
import { useTargetsSet } from "@/lib/nutrition/useTargetsSet";
import {
  nutritionApi, useNutritionData, type Food, type FoodInput, type LogEntry, type Macros, type Meal, type MealInput,
  type MealItem, type SpendChoice, type WriteResult,
} from "@/lib/nutritionData";
import { servingTotals } from "@/lib/labelScan/servingTotals";
import { linkOptions, mealSpend, NO_MEAL, pickByName, priceToOffer } from "@/lib/savedSpendLinks";

const OPTIONAL_MACROS: Field[] = [
  { name: "carbs", label: "Carbs (g)", type: "number", optional: true, step: "any" },
  { name: "fat", label: "Fat (g)", type: "number", optional: true, step: "any" },
];

const MACROS: Field[] = [
  { name: "cal", label: "Calories", type: "number", optional: true },
  { name: "p", label: "Protein (g)", type: "number", optional: true },
  ...OPTIONAL_MACROS,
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



// ---- Validation (shapes only; the database does all macro math) ----------------

const bad = (v: unknown) => v == null || typeof v !== "number" || !Number.isFinite(v);

function checkMacros(v: Record<string, unknown>) {
  if (bad(v.cal)) return "Calories are required.";
  if (bad(v.p)) return "Protein is required.";
  if ((v.cal as number) < 0 || (v.p as number) < 0) return "Values can't be negative.";
  if ([v.carbs, v.fat].some((n) => n != null && (bad(n) || (n as number) < 0))) return "Carbs and fat must be nonnegative numbers or left blank.";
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
  carbs: (v.carbs as number | null) ?? null,
  fat: (v.fat as number | null) ?? null,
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

export type SheetState =
  | { kind: "choose" }
  | { kind: "entryDetails" | "entryOptions" | "entryDelete"; row: LogEntry }
  /** `values`: what was typed, coming back from catalogSave. */
  | { kind: "catalog"; food: CatalogFood; values?: Values }
  | { kind: "catalogSave"; food: CatalogFood; values: Values }
  | { kind: "typed"; row?: LogEntry; recent?: { name: string } & Macros }
  | { kind: "label"; file: File }
  | { kind: "portions"; row: LogEntry }
  | { kind: "logMeal"; meal?: Meal }
  | { kind: "spendAmount"; meal: Meal; log: (each: number) => void }
  | { kind: "priceOffer"; row?: Meal; values: Record<string, unknown>; spend: string; price: number }
  | { kind: "logFood"; food: Food }
  | { kind: "mealHub"; meal: Meal }
  | { kind: "ingredients"; meal: Meal }
  | { kind: "meal"; row?: Meal }
  | { kind: "food"; row?: Food; fromEntry?: LogEntry };

/**
 * Nutrition: Food log, Food library and Trends, as tabs over one set of data and sheets. On its
 * own pages a tab switch changes the address without reloading; in a group it switches in place.
 */
export function NutritionScreen({ tab, show: initialShow = "all", date: dateParam, week: weekParam }: { tab: NutritionTab; show?: LibraryShow; date?: string; week?: string }) {
  const today = logicalToday();
  const [date, setDate] = useState(() => initialDate(dateParam, today));
  // Trends' week, once picked; until then it's the selected day's.
  const [pickedWeek, setPickedWeek] = useState(() => parseWeekParam(weekParam, today));
  const week = pickedWeek ?? weekStart(date);
  const weekInHref = week === weekStart(today) ? undefined : week;
  const [current, setCurrent] = useState(tab);
  const [show, setShow] = useState(initialShow);
  // On Nutrition's own pages the address follows the tab; in a group's page it stays put.
  const standalone = nutritionTabOf(usePathname()) != null;
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const { data, failed, reload } = useNutritionData(date);
  const recentLog = useRecentFoodLog(data);
  const canScan = canScanLabel(useAiOff());
  const targetsSet = useTargetsSet();

  const hrefOf = (to: NutritionTab, d: string) => nutritionHref(to, { show, date: d === today ? undefined : d, week: weekInHref });
  const goTo = (to: NutritionTab, d = date) => {
    setCurrent(to);
    setDate(d);
    if (standalone) window.history.pushState(null, "", hrefOf(to, d));
  };
  // Keeps the address on the tab, day and segment shown, so a reload or a shared link lands on
  // them. From this screen's own state, not the pathname, which catches up a render later.
  useEffect(() => {
    if (!standalone) return;
    const href = nutritionHref(current, { show, date: date === today ? undefined : date, week: weekInHref });
    if (window.location.pathname + window.location.search !== href) window.history.replaceState(null, "", href);
  }, [standalone, current, show, date, today, weekInHref]);
  // Back and forward between tabs.
  useEffect(() => {
    if (!standalone) return;
    const onPop = () => {
      const to = nutritionTabOf(window.location.pathname);
      if (!to) return;
      const q = new URLSearchParams(window.location.search);
      setCurrent(to);
      if (to === "log") setDate(initialDate(q.get("date") ?? undefined, logicalToday()));
      if (to === "library") setShow(parseLibraryShow(q.get("show")));
      // No ?week= is this week.
      if (to === "trends") setPickedWeek(parseWeekParam(q.get("week"), logicalToday()) ?? weekStart(logicalToday()));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [standalone]);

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

  if (!data || targetsSet === null) {
    return failed ? (
      <main className="screen">
        <ScreenHeader title="Nutrition" back="/tabs" />
        <LoadFailed message="Couldn’t load Nutrition." onRetry={reload} />
      </main>
    ) : (
      <PageSkeleton />
    );
  }

  const { meals, foods, spends } = data;

  /** The one way into adding food. */
  const openAddFood = () => setSheet({ kind: "choose" });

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
    // Extras (more of an ingredient, or a food not in the meal) are their own entries, written
    // with the meal in one call: one Undo takes all of it back, and a failure writes none of it.
    const more = extra.length ? ` Plus ${extra.map((x) => `${grams(x.servings)}× ${foodById.get(x.foodId)?.name ?? "food"}`).join(", ")}.` : "";
    const r = await nutritionApi.logMeal(d, meal.id, portions, minus, each, spendFor ?? meal.spend?.id, extra);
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
    if (r.status === "extra_not_found") {
      setNotice({ text: `${foodById.get(r.foodId)?.name ?? "One of the extras"} isn't in your foods anymore, so nothing was logged.`, ok: false });
      await reload();
      return;
    }
    // Nothing logged (the meal was deleted meanwhile, say): its extras aren't logged either.
    if (r.status !== "saved") return void (await run(Promise.resolve(r)));
    // What was spent comes from what the database wrote, not from this screen's copy of the link.
    const spent = r.status !== "saved" ? ""
      : r.spent ? ` Added ${money(r.spent.amount)} to spending (${r.spent.what}).`
      : r.spendMissing ? ` No spending logged: ${r.spendMissing} has no amount now.` : "";
    await run(Promise.resolve(r), `Logged ${meal.name} to ${fmtDay(d)}.${more}${spent}`);
  };
  /**
   * Logs a confirmed label. Saved to foods, it's logged from the new food, so the entry
   * keeps its servings; else as a one-off with the totals. If the name is taken, it's
   * still logged, as a one-off, and the notice says it wasn't saved.
   */
  const logLabel = async (l: LabelLog, catalogEstimate = false) => {
    setSheet(null);
    const done = `Logged ${l.name} to ${fmtDay(l.date)}.`;
    const log = catalogEstimate ? nutritionApi.logCatalogEstimate : nutritionApi.logTyped;
    if (l.save) {
      const saved = await nutritionApi.saveFood(labelFoodInput(l));
      if (saved.status === "saved" && saved.id) return void (await run(nutritionApi.logFood(l.date, saved.id, l.servings), `${done} Saved to foods.`));
      const t = servingTotals(l, l.servings);
      const r = await log(l.date, l.name, { cal: t.calories, p: t.protein_g, carbs: t.carbs_g, fat: t.fat_g });
      await run(Promise.resolve(r), done);
      if (r.status === "saved") setNotice({ text: `${done} Not saved to foods: ${saved.status === "conflict" ? `"${saved.name}" already exists.` : "saving failed."}`, ok: false });
      return;
    }
    const t = servingTotals(l, l.servings);
    await run(log(l.date, l.name, { cal: t.calories, p: t.protein_g, carbs: t.carbs_g, fat: t.fat_g }), done);
  };
  /** Saves a reviewed catalog food without logging it. A name already taken saves nothing. */
  const saveCatalogFood = async (input: FoodInput) => {
    setSheet(null);
    await run(nutritionApi.saveFood(input), `Saved ${input.name} to your foods.`);
  };
  /**
   * Adds a catalog food to a saved meal's ingredients, saving it to foods first; a food already
   * named so is used as it is. Two writes: the food's save shows its Undo, and the meal's
   * ingredients change as Save in the ingredients editor does.
   */
  const addCatalogToMeal = async (input: FoodInput, meal: Meal, servings: number) => {
    setSheet(null);
    setNotice(null);
    const food = await saveOrReuseFood(nutritionApi.saveFood, foods, input);
    if (food.status === "failed") return void setNotice({ text: `Couldn't save ${input.name} to your foods, so ${meal.name} didn't change.`, ok: false });
    const r = await nutritionApi.setMealItems(meal.id, mergeMealItem(meal.items, { foodId: food.id, servings }));
    if (r.status === "saved") {
      const kept = food.status === "reused" ? " It was already in your foods, so those values were kept." : " Saved to your foods too.";
      return void (await run(Promise.resolve(r), `Added ${food.name} to ${meal.name}.${kept}`));
    }
    await reload();
    setNotice({ text: `${meal.name} didn't change.${food.status === "saved" ? ` ${food.name} is saved to your foods.` : ""}`, ok: false });
  };
  /** The ingredients editor's catalog pick, saved to foods (or the food already named so) and loaded before it's listed. */
  const catalogIngredient = async (c: CatalogFood): Promise<{ foodId: string } | { error: string }> => {
    const name = catalogFoodName(c);
    if (c.calories == null || c.protein_g == null)
      return { error: `${name} has no calories or protein in the catalog. Find it in Add food to type them in, and save it from there.` };
    const food = await saveOrReuseFood(nutritionApi.saveFood, foods, labelFoodInput({
      name, servingSize: c.servingSize, calories: c.calories, protein_g: c.protein_g, carbs_g: c.carbs_g, fat_g: c.fat_g,
    }));
    if (food.status === "failed") return { error: `Couldn't save ${name} to your foods.` };
    await reload();
    return { foodId: food.id };
  };
  const foodById = new Map(foods.map((f) => [f.id, f]));
  const shownTargets = showTargets(targetsSet) ? data.targets : null;

  return (
    <main className="screen">
      <ScreenHeader title="Nutrition" back="/tabs" right={<><ArchiveButton tab="nutrition" /><ExportButton tab="nutrition" /></>} />
      <ArchivedBar tab="nutrition" />
      <NutritionTabs value={current} onChange={(to) => goTo(to)} />
      {notice && (
        <p role={notice.ok ? "status" : "alert"} style={{ color: notice.ok ? "var(--text-2)" : "var(--danger)", fontSize: "var(--t-sm)", margin: 0 }}>
          {notice.text}
        </p>
      )}

      <div role="tabpanel" id={`nutrition-${current}-panel`} aria-labelledby={`nutrition-${current}-tab`} className="nutrition-panel">
        {current === "log" && (
          <FoodLogView data={data} date={date} today={today} onDate={setDate} targets={shownTargets} open={setSheet} openAddFood={openAddFood} canScan={canScan} />
        )}
        {current === "library" && <FoodLibraryView meals={meals} foods={foods} recent={recentLog} show={show} onShow={setShow} open={setSheet} />}
        {current === "trends" && (
          <TrendsView
            days={data.days}
            targetsShown={shownTargets != null}
            date={date}
            today={today}
            week={week}
            onWeek={setPickedWeek}
            onPickDay={(d) => {
              goTo("log", d);
              window.scrollTo({ top: 0 });
            }}
          />
        )}
      </div>

      {sheet?.kind === "choose" && (
        <AddFoodSheet
          foods={foods}
          meals={meals}
          library={recentLog.links ? recentLibraryItems(recentLog.links, meals, foods, Infinity) : []}
          oneOffs={recentLog.oneOffs ? recentOneOffs(recentLog.oneOffs, Infinity) : []}
          canScan={canScan}
          onClose={() => setSheet(null)}
          onManual={() => setSheet({ kind: "typed" })}
          onScan={(file) => setSheet({ kind: "label", file })}
          onPick={(item) =>
            setSheet(
              item.kind === "food" ? { kind: "logFood", food: item.food }
              : item.kind === "meal" ? { kind: "logMeal", meal: item.meal }
              : item.kind === "entry" ? { kind: "typed", recent: item.entry }
              : { kind: "catalog", food: item.food },
            )
          }
        />
      )}

      {sheet?.kind === "catalog" && (() => {
        const food = sheet.food;
        const weight = catalogServingWeight(food.servingSize);
        const generic = food.source === "USDA FoodData Central";
        const portions = food.portions ?? [];
        const servingsOf = (v: Record<string, unknown>) => catalogServings(Number(v.amount), String(v.unit), String(v.servingSize), portions);
        return (
          <FormSheet
            title="Review food"
            intro={generic ? `USDA · Generic · Estimate: ${portions.length ? `values for ${portions[0].label} (${portions[0].grams} g)` : "reference values per 100 g"}.` : `${food.source === "Open Food Facts" ? "Open Food Facts" : "USDA · Branded"} · ${food.basis}.`}
            fields={[
              { name: "name", label: "Food", full: true },
              { name: "servingSize", label: "One serving is", full: true },
              { name: "cal", label: "Calories per serving", type: "number", optional: true, step: "any" },
              { name: "p", label: "Protein (g) per serving", type: "number", optional: true, step: "any" },
              ...OPTIONAL_MACROS.map((field) => ({ ...field, label: field.label + " per serving" })),
              { name: "amount", label: "Amount eaten", type: "number", step: "any" },
              ...(weight ? [{ name: "unit", label: "In", type: "select", options: ["servings", ...(weight.unit === "g" ? portions.map(catalogPortionUnit) : []), weight.unit] } as Field] : []),
              { name: "date", label: "Date", type: "date" },
              { name: "save", label: "Save to my foods", type: "toggle" },
            ]}
            initial={sheet.values ?? {
              name: catalogFoodName(food),
              servingSize: food.servingSize,
              cal: food.calories,
              p: food.protein_g,
              carbs: food.carbs_g,
              fat: food.fat_g,
              amount: 1,
              unit: "servings",
              date,
            }}
            preview={(v) => quantityPreview({ cal: v.cal as number | null, p: v.p as number | null }, servingsOf(v))}
            validate={(v) =>
              checkTyped(v)
              ?? (!v.servingSize ? "Serving size is required." : null)
              ?? (servingsOf(v) == null ? (v.unit === "servings" || !weight ? "Amount must be more than 0." : `One serving needs a weight in ${v.unit === "mL" ? "mL" : "g"} to log by ${v.unit}.`) : null)
            }
            submitLabel="Log food"
            extra={{
              label: "Save…",
              validate: (v) => (!String(v.name ?? "").trim() ? "Food is required." : !v.servingSize ? "Serving size is required." : checkMacros(v)),
              run: (v) => setSheet({ kind: "catalogSave", food, values: v }),
            }}
            onClose={() => setSheet({ kind: "choose" })}
            onSubmit={(v) => void logLabel({
              ...reviewedCatalogFood(v),
              date: String(v.date),
              servings: servingsOf(v)!,
              save: Boolean(v.save),
            }, food.basis === "Generic USDA estimate" && v.cal === food.calories && v.p === food.protein_g)}
          />
        );
      })()}

      {sheet?.kind === "catalogSave" && (() => {
        const input = labelFoodInput(reviewedCatalogFood(sheet.values));
        return (
          <CatalogSaveSheet
            name={input.name}
            meals={meals}
            onClose={() => setSheet({ kind: "catalog", food: sheet.food, values: sheet.values })}
            onSave={() => void saveCatalogFood(input)}
            onAddToMeal={(mealId, servings) => {
              const meal = meals.find((m) => m.id === mealId);
              if (meal) void addCatalogToMeal(input, meal, servings);
            }}
          />
        );
      })()}

      {(sheet?.kind === "entryDetails" || sheet?.kind === "entryOptions") && (() => {
        const { row } = sheet;
        return (
          <Sheet title={sheet.kind === "entryDetails" ? row.name : "Entry options"} onClose={() => setSheet(null)}>
            <p className="sheet-intro">{entryDetails(row)}</p>
            {sheet.kind === "entryDetails" && (
              <p className="num">{[
                `${fmtNum(row.cal)} kcal`,
                `${grams(row.p)} g protein`,
                row.carbs != null && `${grams(row.carbs)} g carbs`,
                row.fat != null && `${grams(row.fat)} g fat`,
              ].filter(Boolean).join(" · ")}</p>
            )}
            <div className="nl-entry-actions">
              <button type="button" className="btn" autoFocus onClick={() => setSheet({ kind: row.portions == null ? "typed" : "portions", row })}>Edit entry</button>
              {row.portions == null && row.foodId == null && row.source !== "saved_meal" && (
                <button type="button" className="btn" onClick={() => setSheet({ kind: "food", fromEntry: row })}>Save for reuse</button>
              )}
              <button type="button" className="btn" onClick={() => setSheet({ kind: "entryDelete", row })}>Delete entry</button>
            </div>
          </Sheet>
        );
      })()}

      {sheet?.kind === "entryDelete" && (
        <Sheet title="Confirm delete" onClose={() => setSheet(null)}>
          <p className="sheet-intro">Delete {sheet.row.name} from the food log?</p>
          <div className="sheet-actions">
            <button type="button" className="btn" autoFocus onClick={() => setSheet(null)}>Cancel</button>
            <button type="button" className="btn btn-danger" onClick={() => {
              void run(nutritionApi.removeEntry(sheet.row.id));
              setSheet(null);
            }}>Delete entry</button>
          </div>
        </Sheet>
      )}

      {sheet?.kind === "typed" && (
        <FormSheet
          title={sheet.row ? "Edit entry" : "Add food"}
          intro={sheet.row && entryDetails(sheet.row)}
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
            else run(nutritionApi.logTyped(d, name, macrosOf(v)), `Logged ${name} to ${fmtDay(d)}.`);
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
          preview={(v) => quantityPreview(sheet.food, v.portions as number | null)}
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
          intro={entryDetails(sheet.row)}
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
          onDelete={() => (run(nutritionApi.removeMeal(sheet.meal.id)), setSheet(null))}
        />
      )}

      {sheet?.kind === "ingredients" && (
        <IngredientsSheet
          meal={sheet.meal}
          foods={foods}
          onCatalogFood={catalogIngredient}
          onClose={() => setSheet(null)}
          onSave={(items) => {
            run(nutritionApi.setMealItems(sheet.meal.id, items), `Saved ingredients for ${sheet.meal.name}.`);
            setSheet(null);
          }}
        />
      )}

      {sheet?.kind === "food" && (
        <FormSheet
          title={sheet.row ? "Edit food" : sheet.fromEntry ? "Save for reuse" : "Add food"}
          intro={sheet.row && foodUsage(sheet.row.id, meals)}
          fields={FOOD_FIELDS}
          confirm={!!sheet.row}
          validate={checkFood}
          initial={sheet.row ? { ...sheet.row, aliases: sheet.row.aliases.join(", ") } : { ...sheet.fromEntry, amount: 1, unit: "serving" }}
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

