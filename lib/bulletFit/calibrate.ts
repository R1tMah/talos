import { escapePlain } from "../resumeTex/escape";
import type { BulletLayout } from "./bulletLayout";
import { paragraphItems } from "./paragraphItems";
import type { LineFitCalibration } from "./readCalibration";
import { texGlyphs } from "./texGlyphs";
import { widthNeeded } from "./widthNeeded";

/**
 * A template's calibration after the owner says a bullet really took `lines` lines in
 * Overleaf. That bounds the true line width: at least what `lines` lines need, and below
 * what `lines - 1` would need. Older bounds that contradict the new ones are dropped (the
 * template or the estimate changed since), so the newest observation always holds.
 */
export function calibrate(
  cal: LineFitCalibration | null,
  bullet: { body: string; format: string },
  layout: Pick<BulletLayout, "fontSize" | "trailingSpace">,
  lines: number,
): LineFitCalibration {
  const tex = bullet.format === "latex" ? bullet.body : escapePlain(bullet.body);
  const items = paragraphItems(texGlyphs(tex), layout.fontSize, layout.trailingSpace);
  const min = widthNeeded(items, lines);
  const max = lines > 1 ? widthNeeded(items, lines - 1) : undefined;
  const out: LineFitCalibration = { min, ...(max !== undefined ? { max } : {}) };
  if (cal?.min !== undefined && cal.min > min && (max === undefined || cal.min < max)) out.min = cal.min;
  if (cal?.max !== undefined && cal.max > out.min! && (out.max === undefined || cal.max < out.max)) out.max = cal.max;
  // The database keeps bounds to 50-2000pt; one outside says nothing about a resume's line.
  for (const k of ["min", "max"] as const) if (out[k] !== undefined && (out[k] < 50 || out[k] > 2000)) delete out[k];
  return out;
}
