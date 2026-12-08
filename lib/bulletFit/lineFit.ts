// How much of a line a bullet uses, set in the template's font at its width. An estimate:
// widths are Computer Modern's (cmMetrics.ts), the width is the preamble's (bulletLayout.ts)
// as calibrated, and the breaks are TeX's ragged-right ones (breakLines.ts).

import { escapePlain } from "../resumeTex/escape";
import { breakLines } from "./breakLines";
import type { BulletLayout } from "./bulletLayout";
import { paragraphItems } from "./paragraphItems";
import { texGlyphs } from "./texGlyphs";
import { widthNeeded } from "./widthNeeded";

/** "over": a short last line, so a little cutting saves a line. "near": barely fits, so it may wrap. */
export type FitLevel = "ok" | "near" | "over";

export interface LineFit {
  lines: number;
  /** Width of the text on one long line over the line width: "1.05 lines". */
  ratio: number;
  /** How full the last line is, 0 to 1. */
  lastFill: number;
  /** Characters to cut to lose the last line (0 on one line). */
  charsOver: number;
  /** Characters of room before another line starts. */
  charsLeft: number;
  level: FitLevel;
  /** A few words for a flag: "Wraps", "Nearly full", "2 lines". */
  label: string;
  /** One sentence for the flag's title and the editor. */
  detail: string;
  /** The two line counts either side of the nearest boundary, for "how many lines did it take?". */
  choices: [number, number];
}

/** Cutting this many characters or fewer saves a line: the last line is a short spill. */
const SPILL_CHARS = 25;
/** This many characters of room or fewer is within the estimate's error. */
const NEAR_CHARS = 2;

const linesWord = (n: number) => (n === 1 ? "one line" : `${n} lines`);
const about = (n: number) => `about ${n} character${n === 1 ? "" : "s"}`;

export function lineFit(bullet: { body: string; format: string }, layout: BulletLayout): LineFit {
  const tex = bullet.format === "latex" ? bullet.body : escapePlain(bullet.body);
  const items = paragraphItems(texGlyphs(tex), layout.fontSize, layout.trailingSpace);
  const L = layout.lineWidth;
  const broken = breakLines(items, L);
  const lines = broken.widths.length;
  const total = items.reduce((w, it) => w + it.width, 0);
  const chars = items.reduce((n, it) => n + (it.kind === "box" ? it.glyphs : 1), 0);
  // This bullet's average character, spaces included, for turning points into characters.
  const avg = chars ? total / chars : layout.fontSize / 2;
  const lastFill = Math.min(1, broken.widths[lines - 1] / L);
  const charsOver = lines > 1 ? Math.max(1, Math.ceil((widthNeeded(items, lines - 1) - L) / avg)) : 0;
  const charsLeft = Math.max(0, Math.floor((L - widthNeeded(items, lines)) / avg));
  const ratio = total / L;

  if (lines > 1 && charsOver <= SPILL_CHARS) {
    const blank = broken.widths[lines - 1] < 0.5;
    return {
      lines, ratio, lastFill, charsOver, charsLeft, level: "over", label: "Wraps", choices: [lines - 1, lines],
      detail: blank
        ? `Fills ${linesWord(lines - 1)} to the edge, so the space the template adds after it starts another, empty line: cut ${about(charsOver)}.`
        : `Probably ${about(charsOver)} over ${linesWord(lines - 1)}, so a word or two wraps onto line ${lines} (${ratio.toFixed(2)} lines).`,
    };
  }
  if (charsLeft <= NEAR_CHARS) {
    return {
      lines, ratio, lastFill, charsOver, charsLeft, level: "near", label: "Nearly full", choices: [lines, lines + 1],
      detail: `Fits on ${linesWord(lines)} with ${about(charsLeft)} to spare, within the estimate's error: it may wrap.`,
    };
  }
  return {
    lines, ratio, lastFill, charsOver, charsLeft, level: "ok", label: lines === 1 ? "1 line" : `${lines} lines`,
    choices: lines === 1 ? [1, 2] : [lines - 1, lines],
    detail: lines === 1
      ? `Fits on one line, ${Math.round(lastFill * 100)}% full (${about(charsLeft)} to spare).`
      : `${lines} lines, the last one ${Math.round(lastFill * 100)}% full.`,
  };
}
