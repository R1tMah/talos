"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CatalogFood } from "./CatalogFood";
import { catalogDetail } from "./catalogDetail";

export type CatalogSearchState =
  | { status: "idle" }
  | { status: "loading" }
  /** `key` names the query and type the foods answer. */
  | { status: "done"; foods: CatalogFood[]; key: string }
  | { status: "error"; message: string };

// USDA's answers aren't personal and the server caches them for a day, so they're kept for the
// whole page session, across sheets, the oldest dropped past 100 queries.
const remembered = new Map<string, CatalogFood[]>();
const memoryKey = (query: string, type: "branded" | "generic") => `${type}:${query.trim().replace(/\s+/g, " ").toLowerCase().slice(0, 100)}`;

/**
 * The food catalog (USDA, or Open Food Facts when USDA's branded search fails) through /api/nutrition/catalog (no model call): `search` runs one query,
 * dropping any answer to an older one, and `detail` swaps a branded food's calculated values
 * for its package label, or serves a generic food at a household portion, when USDA has them
 * (else it gives the food back as it was). An answer already had this session comes back at once,
 * with no request, and `remembers` says whether one will, so a caller can skip its typing pause.
 */
export function useCatalogSearch() {
  const [state, setState] = useState<CatalogSearchState>({ status: "idle" });
  const latest = useRef<AbortController | null>(null);
  useEffect(() => () => latest.current?.abort(), []);

  const search = useCallback(async (query: string, type: "branded" | "generic") => {
    latest.current?.abort();
    const q = query.trim();
    if (q.length < 2) return setState({ status: "idle" });
    const key = memoryKey(q, type);
    const known = remembered.get(key);
    if (known) return setState({ status: "done", foods: known, key });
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
      else {
        remembered.delete(key);
        remembered.set(key, data.foods);
        if (remembered.size > 100) remembered.delete(remembered.keys().next().value!);
        setState({ status: "done", foods: data.foods, key });
      }
    } catch {
      if (!controller.signal.aborted) setState({ status: "error", message: "Catalog search isn't available. Your foods and meals still work." });
    }
  }, []);

  const reset = useCallback(() => {
    latest.current?.abort();
    setState({ status: "idle" });
  }, []);

  const detail = useCallback((food: CatalogFood) => catalogDetail(food), []);

  const remembers = useCallback((query: string, type: "branded" | "generic") => remembered.has(memoryKey(query, type)), []);

  return { state, search, reset, detail, remembers };
}
