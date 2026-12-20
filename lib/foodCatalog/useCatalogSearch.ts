"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CatalogFood } from "./CatalogFood";

export type CatalogSearchState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; foods: CatalogFood[] }
  | { status: "error"; message: string };

/**
 * The food catalog (USDA, or Open Food Facts when USDA's branded search fails) through /api/nutrition/catalog (no model call): `search` runs one query,
 * dropping any answer to an older one, and `detail` swaps a branded food's calculated values
 * for its package label when USDA has them (else it gives the food back as it was).
 */
export function useCatalogSearch() {
  const [state, setState] = useState<CatalogSearchState>({ status: "idle" });
  const latest = useRef<AbortController | null>(null);
  useEffect(() => () => latest.current?.abort(), []);

  const search = useCallback(async (query: string, type: "branded" | "generic") => {
    latest.current?.abort();
    const q = query.trim();
    if (q.length < 2) return setState({ status: "idle" });
    const controller = new AbortController();
    latest.current = controller;
    setState({ status: "loading" });
    try {
      const response = await fetch("/api/nutrition/catalog", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: q.slice(0, 100), type }),
        signal: controller.signal,
      });
      const data = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      // 429 says to wait; anything else (no key, USDA down) is the same to the user.
      if (response.status === 429) setState({ status: "error", message: data?.error ?? "Too many searches. Try again in a minute." });
      else if (!response.ok || !Array.isArray(data?.foods)) setState({ status: "error", message: "Catalog search isn't available. Your foods and meals still work." });
      else setState({ status: "done", foods: data.foods });
    } catch {
      if (!controller.signal.aborted) setState({ status: "error", message: "Catalog search isn't available. Your foods and meals still work." });
    }
  }, []);

  const reset = useCallback(() => {
    latest.current?.abort();
    setState({ status: "idle" });
  }, []);

  const detail = useCallback(async (food: CatalogFood): Promise<CatalogFood> => {
    if (food.source !== "USDA Branded Foods") return food;
    try {
      const response = await fetch("/api/nutrition/catalog", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: food.id }),
      });
      const data = response.ok ? await response.json() : null;
      return data?.serving ? { ...food, ...data.serving, basis: "Package label" } : food;
    } catch {
      return food;
    }
  }, []);

  return { state, search, reset, detail };
}
