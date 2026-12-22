import { fakeNextCache } from "../helpers/fakeNextCache";
import { afterEach, describe, expect, it, vi } from "vitest";
import { catalogChatOptions } from "@/lib/foodCatalog/catalogChatOptions";
import { catalogDetail } from "@/lib/foodCatalog/catalogDetail";
import { getCatalogPortions } from "@/lib/foodCatalog/getCatalogPortions";
import { parseUsdaFoods } from "@/lib/foodCatalog/parseUsdaFoods";
import { parseUsdaPortions } from "@/lib/foodCatalog/parseUsdaPortions";
import { catalogPortionUnit } from "@/lib/nutrition/catalogPortionUnit";
import { catalogServings } from "@/lib/nutrition/catalogServings";

vi.mock("next/cache", () => import("../helpers/fakeNextCache").then((m) => m.fakeNextCache));

afterEach(() => {
  fakeNextCache.store.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const per100 = (kcal: number, protein: number, extra: { carbs?: number; fat?: number } = {}) => [
  { nutrientId: 1008, unitName: "KCAL", value: kcal },
  { nutrientId: 1003, unitName: "G", value: protein },
  ...(extra.carbs != null ? [{ nutrientId: 1005, unitName: "G", value: extra.carbs }] : []),
  ...(extra.fat != null ? [{ nutrientId: 1004, unitName: "G", value: extra.fat }] : []),
];

// Shapes copied from real FDC responses (SR 171287, SR 172673, Foundation 748967).
const srEggPortions = [
  { amount: 1, modifier: "cup (4.86 large eggs)", measureUnit: { name: "undetermined" }, gramWeight: 243 },
  { amount: 1, modifier: "medium", measureUnit: { name: "undetermined" }, gramWeight: 44 },
  { amount: 1, modifier: "extra large", measureUnit: { name: "undetermined" }, gramWeight: 56 },
  { amount: 1, modifier: "small", measureUnit: { name: "undetermined" }, gramWeight: 38 },
  { amount: 1, modifier: "jumbo", measureUnit: { name: "undetermined" }, gramWeight: 63 },
  { amount: 1, modifier: "large", measureUnit: { name: "undetermined" }, gramWeight: 50 },
];
const srEgg = { fdcId: 171287, description: "Egg, whole, raw, fresh", dataType: "SR Legacy", foodNutrients: per100(143, 12.56, { carbs: 0.72, fat: 9.51 }) };
const fnddsEgg = {
  fdcId: 2706, description: "Egg, whole, raw", dataType: "Survey (FNDDS)", foodNutrients: per100(143, 12.6),
  foodMeasures: [
    { disseminationText: "Quantity not specified", gramWeight: 30, rank: 2 },
    { disseminationText: "1 cup", gramWeight: 135, rank: 2 },
    { disseminationText: "1 egg", gramWeight: 30, rank: 1 },
  ],
};

describe("USDA portions", () => {
  it("serves an FNDDS hit at its rank 1 measure with scaled values, dropping Quantity not specified", () => {
    expect(parseUsdaFoods([fnddsEgg])).toEqual([expect.objectContaining({
      servingSize: "30 g (1 egg)", calories: 42.9, protein_g: 3.78,
      portions: [{ label: "1 egg", grams: 30 }, { label: "1 cup", grams: 135 }],
    })]);
  });

  it("keeps 100 g when a generic food has no usable portion", () => {
    const [bare, unusable] = parseUsdaFoods([
      { ...fnddsEgg, foodMeasures: undefined },
      { ...fnddsEgg, foodMeasures: [{ disseminationText: "Quantity not specified", gramWeight: 30, rank: 1 }, { disseminationText: "1 egg", gramWeight: 0, rank: 1 }] },
    ]);
    expect(bare).toMatchObject({ servingSize: "100 g", calories: 143 });
    expect(unusable).toMatchObject({ servingSize: "100 g", calories: 143 });
    expect(unusable.portions).toBeUndefined();
  });

  it("picks 1 large over the cup and extra large for SR Legacy, and keeps the rest", () => {
    const portions = parseUsdaPortions({ foodPortions: srEggPortions });
    expect(portions[0]).toEqual({ label: "1 large", grams: 50 });
    expect(portions.map((p) => p.label)).toEqual(["1 large", "1 cup (4.86 large eggs)", "1 medium", "1 extra large", "1 small", "1 jumbo"]);
  });

  it("prefers a countable portion to ounces, and drops RACC, duplicates and bad grams", () => {
    expect(parseUsdaPortions({ foodPortions: [
      { amount: 1, modifier: "oz", measureUnit: { name: "undetermined" }, gramWeight: 28.35 },
      { amount: 1, modifier: "slice (5\" x 3\" x 1/2\")", measureUnit: { name: "undetermined" }, gramWeight: 40 },
    ] })[0]).toEqual({ label: "1 slice (5\" x 3\" x 1/2\")", grams: 40 });
    expect(parseUsdaPortions({ foodPortions: [
      { amount: 1, modifier: null, measureUnit: { name: "RACC" }, gramWeight: 50 },
      { amount: 1, modifier: "whole without shell", measureUnit: { name: "egg" }, gramWeight: 50.3 },
      { amount: 1, modifier: "whole without shell", measureUnit: { name: "egg" }, gramWeight: 50.3 },
      { amount: 1, modifier: "yolk", measureUnit: { name: "egg" }, gramWeight: NaN },
      { amount: 2, modifier: "white", measureUnit: { name: "egg" }, gramWeight: -1 },
    ] })).toEqual([{ label: "1 egg whole without shell", grams: 50.3 }]);
  });

  it("reads FNDDS detail portions by their description, not the numeric modifier", () => {
    expect(parseUsdaPortions({ foodPortions: [
      { portionDescription: "Quantity not specified", modifier: "90000", measureUnit: { name: "undetermined" }, gramWeight: 30 },
      { portionDescription: "1 egg", modifier: "10205", measureUnit: { name: "undetermined" }, gramWeight: 30 },
    ] })).toEqual([{ label: "1 egg", grams: 30 }]);
  });

  it("turns a count of a portion into servings", () => {
    const portions = [{ label: "1 large", grams: 50 }, { label: "1 medium", grams: 44 }, { label: "0.5 cup", grams: 68 }];
    expect(portions.map(catalogPortionUnit)).toEqual(["large (50 g)", "medium (44 g)", "0.5 cup (68 g)"]);
    expect(catalogServings(2, "medium (44 g)", "50 g (1 large)", portions)).toBe(1.76);
    expect(catalogServings(1, "0.5 cup (68 g)", "50 g (1 large)", portions)).toBe(1.36);
    expect(catalogServings(100, "g", "50 g (1 large)", portions)).toBe(2);
    expect(catalogServings(2, "medium (44 g)", "1 egg", portions)).toBeNull();
    expect(catalogServings(2, "medium (44 g)", "50 g (1 large)")).toBeNull();
  });

  it("rebuilds a picked SR food at its best portion through the route, and leaves it on failure", async () => {
    const [food] = parseUsdaFoods([srEgg]);
    const request = vi.fn().mockResolvedValueOnce(Response.json({ portions: parseUsdaPortions({ foodPortions: srEggPortions }) }));
    vi.stubGlobal("fetch", request);
    expect(await catalogDetail(food)).toMatchObject({ servingSize: "50 g (1 large)", calories: 71.5, protein_g: 6.28, carbs_g: 0.36, fat_g: 4.75 });
    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ id: 171287, generic: true });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("offline")));
    expect(await catalogDetail(food)).toBe(food);
  });

  it("doesn't fetch details for an FNDDS food that came with portions", async () => {
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    const [food] = parseUsdaFoods([fnddsEgg]);
    expect(await catalogDetail(food)).toBe(food);
    expect(request).not.toHaveBeenCalled();
  });

  it("gives no portions for a branded food's details", async () => {
    vi.stubEnv("USDA_FDC_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json([{ fdcId: 5, dataType: "Branded", foodPortions: srEggPortions }])));
    expect(await getCatalogPortions(5)).toBeNull();
  });

  it("offers Chat a generic SR match at its portion", async () => {
    vi.stubEnv("USDA_FDC_API_KEY", "test-key");
    const request = vi.fn()
      .mockResolvedValueOnce(Response.json({ foods: [] }))
      .mockResolvedValueOnce(Response.json({ foods: [srEgg] }))
      .mockResolvedValueOnce(Response.json([{ fdcId: 171287, dataType: "SR Legacy", foodPortions: srEggPortions }]));
    vi.stubGlobal("fetch", request);
    const { generic } = await catalogChatOptions("egg whole raw fresh", "2026-12-22");
    expect(request.mock.calls[2]?.[0].pathname).toBe("/fdc/v1/foods");
    expect(request).toHaveBeenCalledTimes(3);
    expect(generic[0]?.resolved).toMatchObject({ calories_low: 72, protein_low: 6.3 });
    expect(generic[0]?.fields).toContainEqual(["Serving", "50 g (1 large)"]);
  });

  it("keeps Chat's generic match at 100 g when its details fail", async () => {
    vi.stubEnv("USDA_FDC_API_KEY", "test-key");
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json({ foods: [] }))
      .mockResolvedValueOnce(Response.json({ foods: [srEgg] }))
      .mockResolvedValueOnce(new Response("", { status: 500 })));
    const { generic } = await catalogChatOptions("egg whole raw fresh", "2026-12-22");
    expect(generic[0]?.fields).toContainEqual(["Serving", "100 g"]);
  });
});
