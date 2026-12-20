import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { CatalogFood } from "@/lib/foodCatalog/CatalogFood";
import type { AddFoodItem } from "@/lib/nutrition/AddFoodItem";
import { addFoodDetail } from "@/lib/nutrition/addFoodDetail";
import { addFoodKey } from "@/lib/nutrition/addFoodKey";
import { addFoodSearch } from "@/lib/nutrition/addFoodSearch";
import { addFoodSuggestions } from "@/lib/nutrition/addFoodSuggestions";
import { addFoodTag } from "@/lib/nutrition/addFoodTag";
import { canScanLabel } from "@/lib/nutrition/canScanLabel";
import { catalogServings } from "@/lib/nutrition/catalogServings";
import { catalogServingWeight } from "@/lib/nutrition/catalogServingWeight";
import { quantityPreview } from "@/lib/nutrition/quantityPreview";
import { recentLibraryItems, type RecentLogLink } from "@/lib/nutrition/recentLibraryItems";
import { recentOneOffs, type OneOffRow } from "@/lib/nutrition/recentOneOffs";
import { parseUsdaFoods } from "@/lib/foodCatalog/parseUsdaFoods";
import type { Food, Meal } from "@/lib/nutritionData";

const food = (id: string, name: string, extra: Partial<Food> = {}): Food => ({ id, name, aliases: [], amount: 40, unit: "g", cal: 150, p: 5, ...extra });
const meal = (id: string, name: string, extra: Partial<Meal> = {}): Meal => ({
  id, name, aliases: [], unit: "bowl", cal: 600, p: 40, price: null, spend: null, items: [], ...extra,
});
const at = (minute: number) => `2026-12-19T12:${String(minute).padStart(2, "0")}:00+00:00`;
const link = (minute: number, l: Partial<RecentLogLink>): RecentLogLink => ({ foodId: null, mealId: null, mealName: null, at: at(minute), ...l });
const oneOff = (minute: number, name: string, cal = 300, p = 10): OneOffRow => ({ name, cal, p, at: at(minute) });
const catalog = (extra: Partial<CatalogFood> = {}): CatalogFood => ({
  id: 1, name: "Greek yogurt", brand: "Fage", servingSize: "170 g (1 container)", calories: 90, protein_g: 18,
  basis: "Package label", source: "USDA Branded Foods", ...extra,
});

const oats = food("f1", "Oats", { aliases: ["Porridge"] });
const egg = food("f2", "Egg", { amount: 1, unit: "large", cal: 70, p: 6 });
const bowl = meal("m1", "Chicken rice bowl");
const wrap = meal("m2", "Breakfast wrap", { aliases: ["burrito"] });
const keys = (items: AddFoodItem[]) => items.map(addFoodKey);

describe("recent: one read, two views", () => {
  it("counts every log of a library item, while each shows once at its newest", () => {
    const rows = [link(5, { foodId: "f1" }), link(4, { mealName: "chicken RICE bowl" }), link(3, { foodId: "f1" }), link(2, { foodId: "f1" })];
    expect(recentLibraryItems(rows, [bowl], [oats], 20).map((r) => [r.kind, r.at, r.count])).toEqual([
      ["food", at(5), 3],
      ["meal", at(4), 1],
    ]);
  });

  it("counts past the limit, so a limited list still knows what's frequent", () => {
    const rows = [link(5, { foodId: "f1" }), link(4, { foodId: "f2" }), link(3, { foodId: "f2" })];
    expect(recentLibraryItems(rows, [], [oats, egg], 2).map((r) => r.count)).toEqual([1, 2]);
  });

  it("gives each one-off name once, case and spaces ignored, with its newest values", () => {
    const out = recentOneOffs([oneOff(5, " Latte ", 190, 9), oneOff(4, "latte", 120, 6), oneOff(3, "Toast"), oneOff(2, "  ")], 10);
    expect(out).toEqual([
      { name: "Latte", cal: 190, p: 9, at: at(5), count: 2 },
      { name: "Toast", cal: 300, p: 10, at: at(3), count: 1 },
    ]);
    expect(recentOneOffs([oneOff(3, "a"), oneOff(2, "b"), oneOff(1, "c")], 2)).toHaveLength(2);
  });
});

describe("addFoodSuggestions", () => {
  const library = recentLibraryItems(
    [
      link(9, { foodId: "f2" }), link(8, { mealName: "Chicken rice bowl" }), link(7, { mealName: "Chicken rice bowl" }), link(5, { mealName: "Chicken rice bowl" }),
      link(4, { foodId: "f2" }), link(3, { mealName: "Chicken rice bowl" }), link(2, { mealName: "Chicken rice bowl" }), link(1, { foodId: "f1" }),
    ],
    [bowl], [oats, egg], Infinity,
  );
  const offs = recentOneOffs([oneOff(10, "Latte"), oneOff(6, "Latte"), oneOff(4, "Latte"), oneOff(3, "Latte"), oneOff(2, "Toast")], Infinity);

  // The bowl (5 logs) outranks the newer latte (4); the egg, logged twice, is only recent.
  it("puts items logged 3+ times first, most logged first, then the rest newest first, mixing kinds", () => {
    const { frequent, recent } = addFoodSuggestions(library, offs, 8);
    expect(keys(frequent)).toEqual(["m:m1", "e:latte"]);
    expect(keys(recent)).toEqual(["f:f2", "e:toast", "f:f1"]);
  });

  it("caps the whole list, frequent included", () => {
    const { frequent, recent } = addFoodSuggestions(library, offs, 3);
    expect(frequent.length + recent.length).toBe(3);
    expect(keys(recent)).toEqual(["f:f2"]);
  });

  it("has nothing to suggest for a new user", () => {
    expect(addFoodSuggestions([], [], 8)).toEqual({ frequent: [], recent: [] });
  });
});

describe("addFoodSearch", () => {
  const library = recentLibraryItems([link(5, { foodId: "f2" }), link(4, { mealName: "Breakfast wrap" })], [wrap], [egg], Infinity);
  const offs = recentOneOffs([oneOff(3, "Egg sandwich"), oneOff(2, "Scrambled eggs")], Infinity);
  const search = (q: string) => keys(addFoodSearch(q, [oats, egg, food("f3", "Eggplant")], [bowl, wrap], library, offs, 12));

  it("finds foods, meals and one-offs: name start, then a word or alias start, then anywhere", () => {
    expect(search("egg")).toEqual(["f:f2", "e:egg sandwich", "f:f3", "e:scrambled eggs"]);
    expect(search("burr")).toEqual(["m:m2"]);
    expect(search("rice")).toEqual(["m:m1"]);
    expect(search("ridge")).toEqual(["f:f1"]);
    expect(keys(addFoodSearch("bur", [food("a", "Abur cake"), food("z", "Zed", { aliases: ["burger"] })], [], [], [], 12))).toEqual(["f:z", "f:a"]);
  });

  it("breaks ties by the newest log, then by name", () => {
    expect(search("b")).toEqual(["m:m2", "m:m1", "e:scrambled eggs"]);
    expect(keys(addFoodSearch("e", [food("a", "Eb"), food("b", "Ea")], [], [], [], 12))).toEqual(["f:b", "f:a"]);
    const avocado = food("av", "Avocado");
    const logged = recentLibraryItems([link(1, { foodId: "av" })], [], [avocado], Infinity);
    expect(keys(addFoodSearch("a", [food("ap", "Apple"), avocado], [], logged, [], 12))).toEqual(["f:av", "f:ap"]);
  });

  it("is empty for a blank query, and stops at the limit", () => {
    expect(search("  ")).toEqual([]);
    expect(addFoodSearch("e", [oats, egg], [], [], offs, 2)).toHaveLength(2);
  });
});

describe("where a result comes from", () => {
  it("tags each kind, and a generic USDA food as an estimate", () => {
    expect(addFoodTag({ kind: "food", food: oats })).toBe("My food");
    expect(addFoodTag({ kind: "meal", meal: bowl })).toBe("Saved meal");
    expect(addFoodTag({ kind: "entry", entry: { ...oneOff(1, "Latte"), count: 1 } })).toBe("Logged before");
    expect(addFoodTag({ kind: "catalog", food: catalog() })).toBe("USDA · Branded");
    expect(addFoodTag({ kind: "catalog", food: catalog({ source: "USDA FoodData Central", basis: "Generic USDA estimate" }) })).toBe("USDA · Generic · Estimate");
    expect(addFoodTag({ kind: "catalog", food: catalog({ id: "0894700010137", source: "Open Food Facts", basis: "Calculated from Open Food Facts values" }) })).toBe("Open Food Facts");
  });

  it("describes the serving and values, and says when a catalog food needs its label", () => {
    expect(addFoodDetail({ kind: "food", food: egg })).toBe("per 1 large · 70 kcal · 6 g protein");
    expect(addFoodDetail({ kind: "meal", meal: bowl })).toBe("per 1 bowl · 600 kcal · 40 g protein");
    expect(addFoodDetail({ kind: "entry", entry: { ...oneOff(1, "Latte", 190, 9.5), count: 1 } })).toBe("190 kcal · 9.5 g protein");
    expect(addFoodDetail({ kind: "catalog", food: catalog() })).toBe("Fage · 170 g (1 container) · 90 kcal · 18 g protein");
    expect(addFoodDetail({ kind: "catalog", food: catalog({ calories: null, protein_g: null }) })).toBe("Fage · 170 g (1 container) · label values needed");
  });
});

describe("quantities", () => {
  it("shows a USDA serving weight without float noise", () => {
    const [row] = parseUsdaFoods([{ fdcId: 7, description: "Salt", dataType: "Branded", servingSize: 0.8999999761581421, servingSizeUnit: "g" }]);
    expect(row.servingSize).toBe("0.9 g");
  });

  it("reads a catalog serving's weight or volume", () => {
    expect(catalogServingWeight("30 g (2 tbsp)")).toEqual({ amount: 30, unit: "g" });
    expect(catalogServingWeight("355 mL")).toEqual({ amount: 355, unit: "mL" });
    expect(catalogServingWeight("1 cup")).toBeNull();
    expect(catalogServingWeight("0 g")).toBeNull();
  });

  it("turns grams or mL into servings, and leaves a count of servings alone", () => {
    expect(catalogServings(45, "g", "30 g (2 tbsp)")).toBe(1.5);
    expect(catalogServings(150, "g", "100 g")).toBe(1.5);
    expect(catalogServings(2.5, "servings", "1 cup")).toBe(2.5);
    expect(catalogServings(100, "mL", "30 g")).toBeNull();
    expect(catalogServings(100, "g", "1 cup")).toBeNull();
    expect(catalogServings(0, "servings", "30 g")).toBeNull();
    expect(catalogServings(NaN, "servings", "30 g")).toBeNull();
  });

  it("previews totals rounded the way the database rounds a logged food", () => {
    expect(quantityPreview({ cal: 70, p: 6 }, 2)).toBe("= 140 kcal · 12 g protein");
    expect(quantityPreview({ cal: 3.3, p: 3.3 }, 1.5)).toBe("= 5 kcal · 5 g protein");
    expect(quantityPreview({ cal: 133, p: 4.95 }, 1)).toBe("= 133 kcal · 5 g protein");
    expect(quantityPreview({ cal: null, p: 5 }, 1)).toBe("");
    expect(quantityPreview({ cal: 100, p: 5 }, 0)).toBe("");
    expect(quantityPreview({ cal: 100, p: 5 }, null)).toBe("");
  });
});

describe("AI off", () => {
  it("hides Scan label only once AI is known to be off", () => {
    expect(canScanLabel(true)).toBe(false);
    expect(canScanLabel(false)).toBe(true);
    expect(canScanLabel(null)).toBe(true);
  });

  // Everything the catalog route runs, followed import by import, must stay clear of Claude,
  // so the catalog keeps working with AI off.
  it("the USDA catalog route never reaches a model", () => {
    const root = resolve(__dirname, "../..");
    const seen = new Set<string>();
    const fileOf = (from: string, spec: string) => {
      const base = spec.startsWith("@/") ? join(root, spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(from), spec) : null;
      if (!base) return null;
      return [".ts", ".tsx", "/index.ts"].map((ext) => base + ext).find(existsSync) ?? null;
    };
    const walk = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const [, spec] of readFileSync(file, "utf8").matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
        expect(spec, `${file} imports ${spec}`).not.toMatch(/anthropic|lib\/claude|lib\/ai\b|lib\/agent/);
        const next = fileOf(file, spec);
        if (next) walk(next);
      }
    };
    walk(join(root, "app/api/nutrition/catalog/route.ts"));
    walk(join(root, "lib/foodCatalog/useCatalogSearch.ts"));
    expect([...seen].some((f) => f.endsWith("searchFoodCatalog.ts"))).toBe(true);
  });
});
