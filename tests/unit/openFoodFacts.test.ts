// The Open Food Facts fallback: its parser, and /api/nutrition/catalog with the session and both
// catalogs faked (USDA failing or answering, OFF answering or failing).

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fakeNextCache } from "../helpers/fakeNextCache";
import { parseOpenFoodFacts } from "@/lib/foodCatalog/parseOpenFoodFacts";

vi.mock("next/cache", () => import("../helpers/fakeNextCache").then((m) => m.fakeNextCache));
vi.mock("@/lib/sessionUser", () => ({ sessionUser: async () => ({ userId: crypto.randomUUID() }) }));

const yogurt = {
  code: "0894700010137",
  product_name: "Greek Yogurt Nonfat Plain",
  brands: ["xx:chobani"],
  serving_size: "1 serving (170 g)",
  serving_quantity: 170,
  serving_quantity_unit: "g",
  nutriments: { "energy-kcal_100g": 52.9411764705882, proteins_100g: 9.5, carbohydrates_100g: 4, fat_100g: 0 },
};

const usdaBar = {
  fdcId: 11, description: "Greek Yogurt Bar", dataType: "Branded", brandName: "Quest",
  servingSize: 60, servingSizeUnit: "GRM",
  foodNutrients: [{ nutrientId: 1008, unitName: "KCAL", value: 200 }, { nutrientId: 1003, unitName: "G", value: 20 }],
};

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

it("scales OFF's per-100 g values to one serving, strips the brand's language prefix and keeps leading zeros", () => {
  expect(parseOpenFoodFacts([
    yogurt,
    { ...yogurt, code: "20577414", brands: "en:Milbona, Lidl", serving_size: "170g" },
  ])).toEqual([
    {
      id: "0894700010137", name: "Greek Yogurt Nonfat Plain", brand: "chobani", servingSize: "170 g (1 serving)",
      calories: 90, carbs_g: 6.8, fat_g: 0, protein_g: 16.15,
      basis: "Calculated from Open Food Facts values", source: "Open Food Facts",
    },
    expect.objectContaining({ id: "20577414", brand: "Milbona", servingSize: "170 g" }),
  ]);
});

it("skips OFF products with no name, barcode or serving weight, and asks for the label without energy or for a drink", () => {
  const { serving_quantity: _, ...noWeight } = yogurt;
  expect(parseOpenFoodFacts([
    noWeight,
    { ...yogurt, serving_quantity: 0 },
    { ...yogurt, product_name: " " },
    { ...yogurt, code: undefined },
  ])).toEqual([]);
  expect(parseOpenFoodFacts([
    { ...yogurt, nutriments: { proteins_100g: 9.5 } },
    { ...yogurt, serving_quantity: 250, serving_quantity_unit: "ml", serving_size: "250 ml" },
  ])).toMatchObject([
    { servingSize: "170 g (1 serving)", calories: null, protein_g: null, carbs_g: null, basis: "Package label required" },
    { servingSize: "250 mL", calories: null, protein_g: null, basis: "Package label required" },
  ]);
});

async function search(type: "branded" | "generic") {
  const { POST } = await import("@/app/api/nutrition/catalog/route");
  return POST(new Request("http://test/api/nutrition/catalog", { method: "POST", body: JSON.stringify({ query: "greek yogurt", type }) }));
}

it("falls back to Open Food Facts when USDA's branded search fails", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ error: "Bad Request", message: "Invalid request. Please try again." }, { status: 400 }))
    .mockResolvedValueOnce(Response.json({ hits: [yogurt] }));
  vi.stubGlobal("fetch", request);
  const response = await search("branded");
  expect(response.status).toBe(200);
  expect((await response.json()).foods).toMatchObject([{ id: "0894700010137", source: "Open Food Facts", calories: 90 }]);
  const off = request.mock.calls[1];
  expect(String(off?.[0])).toMatch(/^https:\/\/search\.openfoodfacts\.org\/search\?q=greek\+yogurt&/);
  expect(new Headers(off?.[1]?.headers).get("user-agent")).toBe("TALOS/1.0 (https://t4l0s.vercel.app)");
});

it("never calls Open Food Facts while USDA answers, or for a generic search", async () => {
  const request = vi.fn().mockResolvedValueOnce(Response.json({ foods: [usdaBar] }));
  vi.stubGlobal("fetch", request);
  expect((await (await search("branded")).json()).foods).toMatchObject([{ id: 11, source: "USDA Branded Foods" }]);
  expect(request).toHaveBeenCalledTimes(1);

  request.mockReset().mockResolvedValue(new Response("", { status: 400 }));
  expect((await search("generic")).status).toBe(503);
  expect(request).toHaveBeenCalledTimes(1);
});

it("still says search is unavailable when both catalogs fail", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(new Response("", { status: 400 }))
    .mockResolvedValueOnce(new Response("", { status: 503 }));
  vi.stubGlobal("fetch", request);
  const response = await search("branded");
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "Food search is unavailable. You can still enter food by hand." });
  expect(request).toHaveBeenCalledTimes(2);
  expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("[food-catalog] OFF search: HTTP %d"), 503, 12);
});
