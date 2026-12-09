// TeX's line breaking for a ragged-right paragraph, reduced to what bullets need.
// With \raggedright the right margin is 0pt plus 1fil, so every short line has badness 0 and
// costs the same (\linepenalty 10, squared: 100). A line may still shrink its spaces to pull a
// word up: TeX does so when that costs less than an extra line, i.e. (10 + b)² ≤ 200, which
// is a badness b ≤ 4.1, about a third of the spaces' total shrink. First pass only
// (\pretolerance 100, no hyphenation): with fil stretch every line is feasible there unless a
// single word is wider than the line.

import type { ParItem } from "./paragraphItems";

export interface BrokenLines {
  /** Each line's natural width in points, glue at its breaks left out. */
  widths: number[];
  /** True when some line is wider than the measure even fully shrunk (a word too long for a line). */
  overfull: boolean;
}

function badness(over: number, shrink: number): number {
  if (over <= 0) return 0;
  if (over > shrink) return Infinity;
  return Math.min(10000, Math.round(100 * (over / shrink) ** 3));
}

export function breakLines(items: ParItem[], lineWidth: number): BrokenLines {
  const n = items.length;
  // Line starts: 0 and just after each breakable glue. Line ends: each breakable glue, and n.
  const ends: number[] = [];
  items.forEach((it, i) => {
    if (it.kind === "glue" && it.breakable && i > 0 && items[i - 1].kind === "box") ends.push(i);
  });
  ends.push(n);
  const starts = [0, ...ends.slice(0, -1).map((e) => e + 1)];
  const sumW = [0];
  const sumS = [0];
  for (const it of items) {
    sumW.push(sumW[sumW.length - 1] + it.width);
    sumS.push(sumS[sumS.length - 1] + (it.kind === "glue" ? it.shrink : 0));
  }
  // best[k]: least demerits for lines ending at ends[k], with the start of its last line.
  const best: { cost: number; from: number; width: number; overfull: boolean }[] = [];
  for (let k = 0; k < ends.length; k++) {
    let pick = { cost: Infinity, from: -1, width: 0, overfull: false };
    for (let a = 0; a <= k; a++) {
      const prev = a === 0 ? 0 : best[a - 1].cost;
      const width = sumW[ends[k]] - sumW[starts[a]];
      const b = badness(width - lineWidth, sumS[ends[k]] - sumS[starts[a]]);
      const overfull = b > 100;
      // An overfull line is a last resort: far costlier than any count of feasible lines.
      const cost = prev + (overfull ? 1e9 + (width - lineWidth) : (10 + b) ** 2);
      // On a tie TeX keeps the later start (try_break's `d <= minimal_demerits`).
      if (cost <= pick.cost) pick = { cost, from: a, width, overfull };
    }
    best.push(pick);
  }
  const widths: number[] = [];
  let overfull = false;
  for (let k = ends.length - 1; k >= 0; k = best[k].from - 1) {
    widths.unshift(best[k].width);
    overfull ||= best[k].overfull;
  }
  return { widths, overfull };
}
