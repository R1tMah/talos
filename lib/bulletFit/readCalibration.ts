/**
 * A template's line-fit calibration (resume_templates.line_fit), in points of line width.
 * Each bound comes from the owner saying how many lines a bullet really took in Overleaf:
 * the width is at least `min` (a bullet fit) and below `max` (a bullet wrapped).
 */
export interface LineFitCalibration {
  min?: number;
  max?: number;
}

/** Reads the stored value defensively; anything malformed counts as no calibration. */
export function readCalibration(v: unknown): LineFitCalibration | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as { min?: unknown; max?: unknown };
  const ok = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x > 0;
  const out: LineFitCalibration = {};
  if (ok(o.min)) out.min = o.min;
  if (ok(o.max)) out.max = o.max;
  return out.min === undefined && out.max === undefined ? null : out;
}
