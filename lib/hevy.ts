// Lifts from Hevy: the workouts.csv Hevy exports (Settings > Export & Import Data > Export
// Workouts), parsed and checked by code into the same sets a Liftoff import gives, so it saves
// through the same import_liftoff function. Pure: no React, no Supabase.
//
// Hevy names its unit columns for the user's settings (weight_lbs or weight_kg, distance_miles
// or distance_km), so every column is found by its header name, never its position.

import { toLb } from "./toLb";
import { dayOf, num, splitCsv, type LiftSet, type ParseResult } from "./liftoff";

const REQUIRED = ["title", "start_time", "end_time", "exercise_title", "set_index", "set_type", "reps"] as const;

const SET_TYPES: Record<string, string | null> = { normal: null, warmup: "Warm-up", failure: "To failure", dropset: "Drop set" };

const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase();

// A byte-order mark before the first quote would keep splitCsv from seeing the header as quoted.
const unmarked = (text: string) => text.replace(/^(\s*)\uFEFF/, "$1");

/** Column name -> index, when the cells are a Hevy header; else null. */
function columns(cells: string[]): Map<string, number> | null {
  const at = new Map(cells.map((c, i) => [norm(c), i]));
  if (!REQUIRED.every((h) => at.has(h))) return null;
  if (!at.has("weight_lbs") && !at.has("weight_kg")) return null;
  return at;
}

const firstRow = (text: string) => splitCsv(unmarked(text).split(/\r?\n/).find((l) => l.trim()) ?? "")[0] ?? [];

/** True when the text is a Hevy export: its first non-empty line is Hevy's header, in any column order. */
export function isHevyCsv(text: string): boolean {
  return columns(firstRow(text)) != null;
}

/** Minutes since 1970 for a start_time / end_time cell, or null without a time in it. Only differences are used. */
function minutesOf(cell: string): number | null {
  const day = dayOf(cell);
  // The time comes after the date: "26 Dec 2026, 18:30", "Dec 26, 2026, 6:30 PM", "2026-12-26 18:30:00".
  const m = cell.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([AP]M)?\s*$/i);
  if (!day || !m) return null;
  let h = Number(m[1]);
  if (m[3]) h = (h % 12) + (m[3].toUpperCase() === "PM" ? 12 : 0);
  const [y, mo, d] = day.split("-").map(Number);
  return Date.UTC(y, mo - 1, d, h, Number(m[2])) / 60_000;
}

/** "1h 5m" or "42m", the form the Lifts history shows; null when either time is missing or out of order. */
function durationOf(start: string, end: string): string | null {
  const a = minutesOf(start), b = minutesOf(end);
  if (a == null || b == null || b < a) return null;
  const h = Math.floor((b - a) / 60), min = (b - a) % 60;
  return h ? `${h}h ${min}m` : `${min}m`;
}

export interface HevyParseResult extends ParseResult {
  /** Which columns were converted to TALOS's units: the preview says so. */
  converted: { kg: boolean; km: boolean };
}

/** The whole export, checked cell by cell. Blank lines are skipped; any bad row is reported and nothing is saved. */
export function parseHevy(text: string): HevyParseResult {
  const rows = splitCsv(unmarked(text));
  const lines = rows.lines ?? [];
  const headerAt = rows.findIndex((r) => r.some((c) => c.trim()));
  const col = headerAt < 0 ? null : columns(rows[headerAt]);
  if (!col) return { sets: [], errors: ["The first line isn't Hevy's header (title,start_time,end_time,…,exercise_title,…,set_index,set_type,weight_lbs,reps,…)."], converted: { kg: false, km: false } };
  const kg = !col.has("weight_lbs");
  const km = !col.has("distance_miles") && col.has("distance_km");
  const width = rows[headerAt].length;
  const cell = (r: string[], name: string) => {
    const i = col.get(name);
    return i == null ? "" : (r[i] ?? "").trim();
  };

  const errors: string[] = [];
  const sets: LiftSet[] = [];
  // Hevy numbers sets from 0 within each exercise block, so the same exercise done twice in one
  // workout would interleave its sets in history; a later block continues after the earlier one.
  const blockStart = new Map<string, number>();
  const seen = new Map<string, number>();
  let prevBlock = "";

  for (let i = headerAt + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r.some((c) => c.trim())) continue;
    const at = `Line ${lines[i] ?? i + 1}`;
    if (r.length !== width) {
      errors.push(`${at}: has ${r.length} columns, expected ${width}.`);
      continue;
    }
    const start = cell(r, "start_time");
    const exercise = cell(r, "exercise_title");
    const setType = norm(cell(r, "set_type"));
    const fields = {
      set_index: num(cell(r, "set_index")),
      weight: num(cell(r, kg ? "weight_kg" : "weight_lbs")),
      reps: num(cell(r, "reps")),
      distance: num(cell(r, km ? "distance_km" : "distance_miles")),
      duration_seconds: num(cell(r, "duration_seconds")),
      rpe: num(cell(r, "rpe")),
    };
    const bad = (Object.entries(fields) as [string, number | null | "bad"][]).filter(([, v]) => v === "bad").map(([k]) => k);
    const date = dayOf(start);
    const weight = fields.weight as number | null;
    const reps = fields.reps as number | null;
    const index = fields.set_index as number | null;
    if (!date) errors.push(`${at}: start_time "${start}" isn't a date.`);
    else if (!exercise) errors.push(`${at}: exercise_title is empty.`);
    else if (!(setType in SET_TYPES)) errors.push(`${at}: set_type "${cell(r, "set_type")}" isn't normal, warmup, failure or dropset.`);
    else if (bad.length) errors.push(`${at}: ${bad.join(", ")} isn't a number.`);
    else if (index == null || !Number.isInteger(index) || index < 0) errors.push(`${at}: set_index isn't a whole number.`);
    else if (weight != null && weight < 0) errors.push(`${at}: weight is negative.`);
    else if (reps != null && (!Number.isInteger(reps) || reps < 0)) errors.push(`${at}: reps isn't a whole number.`);
    else {
      const ex = `${start}\u0000${exercise.toLowerCase()}`;
      if (ex !== prevBlock) blockStart.set(ex, seen.get(ex) ?? 0);
      prevBlock = ex;
      const order = blockStart.get(ex)! + index + 1;
      seen.set(ex, Math.max(seen.get(ex) ?? 0, order));
      const distance = fields.distance as number | null;
      const notes = [SET_TYPES[setType], cell(r, "exercise_notes")].filter(Boolean).join(" · ");
      sets.push({
        date,
        started: start,
        duration: durationOf(start, cell(r, "end_time")),
        workout: cell(r, "title") || "Workout",
        exercise,
        order,
        weight: weight == null ? null : toLb(weight, kg ? "kg" : "lb"),
        reps,
        distance: distance == null || !km ? distance : Math.round((distance / 1.609344) * 1000) / 1000,
        seconds: fields.duration_seconds as number | null,
        rpe: fields.rpe as number | null,
        notes: notes || null,
      });
    }
  }
  if (!errors.length && !sets.length) errors.push("There are no sets under the header.");
  return { sets, errors, converted: { kg: kg && sets.some((s) => s.weight != null), km: km && sets.some((s) => s.distance != null) } };
}
