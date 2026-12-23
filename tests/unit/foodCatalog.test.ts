import { fakeNextCache } from "../helpers/fakeNextCache";
import { afterEach, expect, it, vi } from "vitest";
import { parseUsdaFoods } from "@/lib/foodCatalog/parseUsdaFoods";
import { catalogChatOptions } from "@/lib/foodCatalog/catalogChatOptions";

const nutrients = [
  { nutrientId: 1008, unitName: "KCAL", value: 200 },
  { nutrientId: 1003, unitName: "G", value: 20 },
];

const product = {
  fdcId: 11,
  description: "Chocolate Chip Cookie Dough Bar",
  dataType: "Branded",
  brandName: "Quest",
  servingSize: 60,
  servingSizeUnit: "GRM",
  householdServingFullText: "1 bar",
  foodNutrients: nutrients,
};

vi.mock("next/cache", () => import("../helpers/fakeNextCache").then((m) => m.fakeNextCache));

afterEach(() => {
  fakeNextCache.store.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("normalizes per-100g amounts, keeps zero values, and declines unsafe volume conversions", () => {
  expect(parseUsdaFoods([product, { ...product, servingSizeUnit: "mL" }, {
    fdcId: 12, description: "Plain tea", dataType: "Foundation",
    foodNutrients: nutrients.map((n) => ({ ...n, value: 0 })),
  }])).toMatchObject([
    { id: 11, brand: "Quest", servingSize: "60 g (1 bar)", calories: 120, protein_g: 12, basis: "Calculated from USDA values" },
    { id: 11, servingSize: "60 mL (1 bar)", calories: null, protein_g: null, basis: "Package label required" },
    { id: 12, brand: null, servingSize: "100 g", calories: 0, protein_g: 0, basis: "Generic USDA estimate" },
  ]);
});

it("uses the direct package label for Chat suggestions and never suggests a missing product variant", async () => {
  vi.stubEnv("USDA_FDC_API_KEY", "test-key");
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ foods: [{ ...product, fdcId: 10, description: "Chocolate Brownie Bar" }, product] }))
    .mockResolvedValueOnce(Response.json({
      fdcId: 11, dataType: "Branded", labelNutrients: { calories: { value: 190 }, protein: { value: 21 } },
    }));
  vi.stubGlobal("fetch", request);
  const { branded: options } = await catalogChatOptions("Quest Chocolate Chip", "2026-12-19");
  expect(options).toHaveLength(1);
  expect(options[0]?.resolved).toMatchObject({ calories: 190, protein_g: 21, date: "2026-12-19" });
  expect(options[0]?.fields).toContainEqual(["Source", "USDA Branded Foods"]);
  expect(request.mock.calls[1]?.[0].pathname).toBe("/fdc/v1/food/11");
});

it("returns a catalog choice and the labeled fallback estimate without committing either", async () => {
  const { decide } = await import("@/lib/agent/run");
  vi.stubEnv("USDA_FDC_API_KEY", "test-key");
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ foods: [product] }))
    .mockResolvedValueOnce(Response.json({
      fdcId: 11, dataType: "Branded", labelNutrients: { calories: { value: 190 }, protein: { value: 21 } },
    }));
  vi.stubGlobal("fetch", request);
  const calls = [{ name: "log_food_estimate", input: {
    name: "Quest Chocolate Chip", calories_low: 110, calories_high: 210, protein_low: 11, protein_high: 22,
  } }];
  const propose = vi.fn(async () => "proposal");
  const ctx = { db: {} as never, today: "2026-12-19", meals: [], foods: [], text: "Ate Quest Chocolate Chip" };
  const cards = await decide(calls, ctx, 0.5, propose);
  expect(cards).toHaveLength(1);
  expect(cards[0]).toMatchObject({ kind: "unsure", options: [{ tool: "Food" }, { tool: "Food estimate" }] });
  expect(propose).toHaveBeenCalledWith("log_food", expect.objectContaining({ calories: 190 }), true);
  await decide(calls, { ...ctx, text: "Ate two Quest Chocolate Chip" }, 0.5, propose);
  expect(request).toHaveBeenCalledTimes(2);
});
