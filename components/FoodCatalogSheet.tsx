"use client";

import { useEffect, useRef, useState } from "react";
import type { CatalogFood } from "@/lib/foodCatalog/CatalogFood";
import type { Food, LogEntry } from "@/lib/nutritionData";
import { Sheet } from "./FormSheet";

export function FoodCatalogSheet({ foods, recent, hasMeals, onManual, onMeal, onSaved, onRecent, onCatalog, onClose }: {
  foods: readonly Food[];
  recent: readonly LogEntry[];
  hasMeals: boolean;
  onManual: () => void;
  onMeal: () => void;
  onSaved: (food: Food) => void;
  onRecent: (entry: LogEntry) => void;
  onCatalog: (food: CatalogFood) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [type, setType] = useState<"branded" | "generic">("branded");
  const [results, setResults] = useState<CatalogFood[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const selection = useRef<AbortController | null>(null);
  useEffect(() => () => selection.current?.abort(), []);
  const [selected, setSelected] = useState<number | null>(null);
  const needle = query.trim().toLowerCase();
  const matching = foods.filter((food) => [food.name, ...food.aliases].some((name) => name.toLowerCase().includes(needle))).slice(0, 6);
  const recentFoods = recent.filter((entry, index) =>
    entry.name.toLowerCase().includes(needle) && recent.findIndex((other) => other.name === entry.name) === index).slice(0, 6);

  async function search(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setResults([]);
    setMessage("");
    try {
      const response = await fetch("/api/nutrition/catalog", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: needle, type }),
      });
      const data = await response.json();
      if (!response.ok) setMessage(data.error || "Food search is unavailable.");
      else if (data.foods.length) setResults(data.foods);
      else setMessage("No usable matches. Try a different search or enter food by hand.");
    } catch {
      setMessage("Food search is unavailable. You can still enter food by hand.");
    } finally {
      setBusy(false);
    }
  }

  async function choose(food: CatalogFood) {
    if (food.source !== "USDA Branded Foods") return onCatalog(food);
    setSelected(food.id);
    const controller = new AbortController();
    selection.current = controller;
    try {
      const response = await fetch("/api/nutrition/catalog", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: food.id }),
        signal: controller.signal,
      });
      const data = response.ok ? await response.json() : null;
      if (!controller.signal.aborted) onCatalog(data?.serving ? { ...food, ...data.serving, basis: "Package label" } : food);
    } catch {
      if (!controller.signal.aborted) onCatalog(food);
    } finally {
      if (!controller.signal.aborted) setSelected(null);
    }
  }

  return (
    <Sheet title="Add food" onClose={onClose}>
      <form className="form" onSubmit={search}>
        <label className="field">
          <span className="label">Search foods</span>
          <input className="input" type="search" value={query} maxLength={100} disabled={busy || selected !== null} onChange={(event) => {
            setQuery(event.target.value);
            setResults([]);
            setMessage("");
          }} />
        </label>
        <label className="field">
          <span className="label">Catalog</span>
          <select className="input" value={type} disabled={busy || selected !== null} onChange={(event) => {
            setType(event.target.value === "generic" ? "generic" : "branded");
            setResults([]);
            setMessage("");
          }}>
            <option value="branded">Branded foods</option>
            <option value="generic">Generic foods</option>
          </select>
        </label>
        <button className="btn btn-primary" disabled={busy || selected !== null || needle.length < 2}>Search USDA</button>
      </form>
      <p role="status">{busy ? "Searching USDA…" : message || (results.length ? `${results.length} results` : "")}</p>
      <div className="sheet-actions">
        <button className="btn" onClick={onManual}>Enter by hand</button>
        {hasMeals && <button className="btn" onClick={onMeal}>Saved meal</button>}
      </div>
      {matching.length > 0 && <section aria-label="Your foods">
        <h3>Your foods</h3>
        {matching.map((food) => <button className="btn btn-block" key={food.id} onClick={() => onSaved(food)}>{food.name}</button>)}
      </section>}
      {recentFoods.length > 0 && <section aria-label="Recent foods">
        <h3>Recent foods</h3>
        {recentFoods.map((entry) => <button className="btn btn-block" key={entry.id} onClick={() => onRecent(entry)}>{entry.name} · {entry.cal} cal</button>)}
      </section>}
      {results.map((food) => (
        <div className="card pad" key={food.id}>
          <p><strong>{food.name}</strong>{food.brand && <><br />{food.brand}</>}</p>
          <p>{food.servingSize}<br />{food.source}</p>
          <button className="btn" aria-label={`Choose ${food.name}${food.brand ? ` by ${food.brand}` : ""}`} disabled={busy || selected !== null} onClick={() => void choose(food)}>{selected === food.id ? "Loading…" : "Choose"}</button>
        </div>
      ))}
    </Sheet>
  );
}
