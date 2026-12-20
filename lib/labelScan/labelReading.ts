// What the label route hands the confirm sheet, and the check every model reply goes
// through before it gets there. The model's JSON is never trusted as it comes.

/** One serving, as printed on the label. */
export interface LabelReading {
  /** A guess from the label or packaging; may be empty, and the owner can edit it. */
  name: string;
  /** As printed: "1 bar (68 g)". */
  serving_size: string;
  calories: number;
  protein_g: number;
  carbs_g?: number | null;
  fat_g?: number | null;
}

export type LabelCheck = { ok: true; reading: LabelReading } | { ok: false; reason: "not_label" | "malformed" };

// Labels print "12g" or "210 kcal"; a number string with its unit is still that number.
const NUMBER_TEXT = /^\s*(\d+(?:\.\d+)?)\s*(?:g|kcal|cal)?\s*$/i;

function amount(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.match(NUMBER_TEXT)?.[1] ?? NaN) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Validates and normalises the model's JSON: a reading, or why there isn't one. */
export function checkLabelReply(raw: unknown): LabelCheck {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, reason: "malformed" };
  const r = raw as Record<string, unknown>;
  if (r.is_label === false) return { ok: false, reason: "not_label" };
  if (r.is_label !== true) return { ok: false, reason: "malformed" };
  const calories = amount(r.calories);
  const protein = amount(r.protein_g);
  if (calories == null || protein == null) return { ok: false, reason: "malformed" };
  return {
    ok: true,
    reading: {
      name: typeof r.name === "string" ? r.name.trim() : "",
      serving_size: (typeof r.serving_size === "string" && r.serving_size.trim()) || "1 serving",
      // The food log stores whole calories.
      calories: Math.round(calories),
      protein_g: Math.round(protein * 10) / 10,
      ...(r.carbs_g !== undefined ? { carbs_g: amount(r.carbs_g) } : {}),
      ...(r.fat_g !== undefined ? { fat_g: amount(r.fat_g) } : {}),
    },
  };
}
