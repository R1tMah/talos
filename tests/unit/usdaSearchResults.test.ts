// Generic USDA search results arrive at a household portion: one bulk details request for the
// hits that lack one, with search results and portions in Next's data cache (faked here).

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fakeNextCache } from "../helpers/fakeNextCache";
import { getCatalogPortions } from "@/lib/foodCatalog/getCatalogPortions";
import { searchFoodCatalog } from "@/lib/foodCatalog/searchFoodCatalog";
import { addFoodDetail } from "@/lib/nutrition/addFoodDetail";

vi.mock("next/cache", () => import("../helpers/fakeNextCache").then((m) => m.fakeNextCache));

beforeEach(() => {
  vi.stubEnv("USDA_FDC_API_KEY", "test-key");
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  fakeNextCache.store.clear();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Search hits and `POST /foods` records shaped like FDC's (Foundation 748967, SR 171287, FNDDS 2706).
const foundationEgg = {
  fdcId: 748967, description: "Eggs, Grade A, Large, egg whole", dataType: "Foundation",
  foodNutrients: [{ nutrientId: 2047, unitName: "KCAL", value: 148 }, { nutrientId: 1003, unitName: "G", value: 12.4 }],
};
const srEgg = {
  fdcId: 171287, description: "Egg, whole, raw, fresh", dataType: "SR Legacy",
  foodNutrients: [{ nutrientId: 1008, unitName: "KCAL", value: 143 }, { nutrientId: 1003, unitName: "G", value: 12.56 }],
};
const fnddsEgg = {
  fdcId: 2706, description: "Egg, whole, raw", dataType: "Survey (FNDDS)",
  foodNutrients: [{ nutrientId: 1008, unitName: "KCAL", value: 143 }, { nutrientId: 1003, unitName: "G", value: 12.6 }],
  foodMeasures: [{ disseminationText: "1 egg", gramWeight: 30, rank: 1 }],
};
const foundationEggDetails = {
  fdcId: 748967, dataType: "Foundation",
  foodPortions: [{ id: 1, amount: 1, modifier: "whole without shell", measureUnit: { name: "egg" }, gramWeight: 50.3 }],
};
const srEggDetails = {
  fdcId: 171287, dataType: "SR Legacy",
  foodPortions: [
    { amount: 1, modifier: "cup (4.86 large eggs)", measureUnit: { name: "undetermined" }, gramWeight: 243 },
    { amount: 1, modifier: "large", measureUnit: { name: "undetermined" }, gramWeight: 50 },
  ],
};

const usda = (...replies: Response[]) => {
  const request = vi.fn();
  for (const reply of replies) request.mockResolvedValueOnce(reply);
  vi.stubGlobal("fetch", request);
  return request;
};
const bulkCalls = (request: ReturnType<typeof vi.fn>) =>
  request.mock.calls.filter(([url]) => url.pathname === "/fdc/v1/foods").map(([, init]) => JSON.parse(init.body));

it("fetches every portionless generic hit's details in one request and lists each at its portion", async () => {
  const request = usda(
    Response.json({ foods: [foundationEgg, srEgg, fnddsEgg] }),
    Response.json([srEggDetails, foundationEggDetails]),
  );
  const foods = await searchFoodCatalog("egg whole", "generic");
  expect(request).toHaveBeenCalledTimes(2);
  expect(bulkCalls(request)).toEqual([{ fdcIds: [748967, 171287], format: "full" }]);
  expect(foods.map((food) => addFoodDetail({ kind: "catalog", food }))).toEqual([
    "1 egg whole without shell (50.3 g) · 74 kcal · 6.2 g protein",
    "1 large (50 g) · 72 kcal · 6.3 g protein",
    "1 egg (30 g) · 43 kcal · 3.8 g protein",
  ]);
  expect(foods[0].portions).toEqual([{ label: "1 egg whole without shell", grams: 50.3 }]);
});

it("lists foods at 100 g when the details request fails, and doesn't remember the failure", async () => {
  const request = usda(Response.json({ foods: [foundationEgg] }), new Response("", { status: 500 }));
  const [food] = await searchFoodCatalog("egg whole", "generic");
  expect(food).toMatchObject({ servingSize: "100 g", calories: 148 });
  expect(food.portions).toBeUndefined();

  // The search itself is remembered, so the retry is the details request alone.
  request.mockResolvedValueOnce(Response.json([foundationEggDetails]));
  const [again] = await searchFoodCatalog("egg whole", "generic");
  expect(request).toHaveBeenCalledTimes(3);
  expect(again.servingSize).toBe("50.3 g (1 egg whole without shell)");
});

it("leaves a timed-out details request at 100 g", async () => {
  const request = usda(Response.json({ foods: [foundationEgg] }));
  request.mockRejectedValueOnce(new DOMException("The operation timed out.", "TimeoutError"));
  const [food] = await searchFoodCatalog("egg whole", "generic");
  expect(food.servingSize).toBe("100 g");
});

it("makes no details request when every hit already has its portions, or for a branded search", async () => {
  const request = usda(Response.json({ foods: [fnddsEgg] }), Response.json({ foods: [{ ...srEgg, dataType: "Branded", servingSize: 50, servingSizeUnit: "g" }] }));
  await searchFoodCatalog("egg", "generic");
  await searchFoodCatalog("egg", "branded");
  expect(request).toHaveBeenCalledTimes(2);
  expect(bulkCalls(request)).toEqual([]);
});

it("answers a repeated search, a new search's known foods and a tap from the cache", async () => {
  const request = usda(
    Response.json({ foods: [foundationEgg] }),
    Response.json([foundationEggDetails]),
    Response.json({ foods: [srEgg, foundationEgg] }),
    Response.json([srEggDetails]),
  );
  await searchFoodCatalog("Egg  Whole", "generic");
  const repeat = await searchFoodCatalog("egg whole ", "generic");
  expect(request).toHaveBeenCalledTimes(2);
  expect(repeat[0].servingSize).toBe("50.3 g (1 egg whole without shell)");

  const other = await searchFoodCatalog("eggs", "generic");
  expect(bulkCalls(request)).toEqual([{ fdcIds: [748967], format: "full" }, { fdcIds: [171287], format: "full" }]);
  expect(other.map((food) => food.servingSize)).toEqual(["50.3 g (1 egg whole without shell)", "50 g (1 large)"]);

  expect(await getCatalogPortions(171287)).toEqual([{ label: "1 large", grams: 50 }, { label: "1 cup (4.86 large eggs)", grams: 243 }]);
  expect(request).toHaveBeenCalledTimes(4);
});

it("never caches a missing key, and never puts the key in a cache key", async () => {
  vi.stubEnv("USDA_FDC_API_KEY", "");
  const request = usda();
  await expect(searchFoodCatalog("egg", "generic")).rejects.toThrow("not configured");
  expect(request).not.toHaveBeenCalled();
  expect(fakeNextCache.store.size).toBe(0);

  vi.stubEnv("USDA_FDC_API_KEY", "test-key");
  usda(Response.json({ foods: [foundationEgg] }), Response.json([foundationEggDetails]));
  await searchFoodCatalog("egg", "generic");
  expect(fakeNextCache.store.size).toBe(2);
  expect([...fakeNextCache.store.keys()].some((key) => key.includes("test-key"))).toBe(false);
});

it("drops a food USDA's details left out without failing the others", async () => {
  usda(Response.json({ foods: [foundationEgg, srEgg] }), Response.json([srEggDetails]));
  const foods = await searchFoodCatalog("egg", "generic");
  expect(foods.map((food) => food.servingSize)).toEqual(["100 g", "50 g (1 large)"]);
  await expect(getCatalogPortions(748967)).rejects.toThrow();
});
