// Where a bullet is set, read from a template's preamble: the font size inside \resumeItem
// and the width a bullet's lines get. Written for Jake's Resume and its variants; anything it
// can't read falls back to Jake's values and is listed in `assumptions`.

import type { LineFitCalibration } from "./readCalibration";

export interface BulletLayout {
  /** Font size of bullet text, in points. */
  fontSize: number;
  /** The line width used for estimates: the preamble's, corrected by calibration. */
  lineWidth: number;
  /** The line width the preamble gives. */
  preambleWidth: number;
  /**
   * Jake's \resumeItem ends with `#1 \vspace`: the space before \vspace stays on the last line
   * (\par only removes glue that comes last), so a bullet needs a space's width to spare.
   */
  trailingSpace: boolean;
  /** What couldn't be read from the preamble and was assumed instead. */
  assumptions: string[];
}

const PT_PER: Readonly<Record<string, number>> = { pt: 1, in: 72.27, cm: 28.45274, mm: 2.845274, bp: 72.27 / 72, pc: 12 };

/** LaTeX's sizes for each class option: \footnotesize, \small, \normalsize, \large. */
const SIZES: Readonly<Record<number, Readonly<Record<string, number>>>> = {
  10: { scriptsize: 7, footnotesize: 8, small: 9, normalsize: 10, large: 12 },
  11: { scriptsize: 8, footnotesize: 9, small: 10, normalsize: 10.95, large: 12 },
  12: { scriptsize: 8, footnotesize: 10, small: 10.95, normalsize: 12, large: 14.4 },
};

/** article's \textwidth when nothing sets it (classes.dtx: 345pt, 360pt, 390pt). */
const ARTICLE_WIDTH: Readonly<Record<number, number>> = { 10: 345, 11: 360, 12: 390 };

/** \leftmargini and \leftmarginii: 2.5em and 2.2em, taken while the font is still cmr10. */
const LEFTMARGIN = [25, 22];

function stripComments(tex: string): string {
  return tex.replace(/(^|[^\\])%.*$/gm, "$1");
}

/** A length like "-0.5in", ".15in", "1.0in" or "2em", in points; null if it isn't one. */
function length(s: string, em: number): number | null {
  const m = /^\s*([+-]?)\s*(\d*\.?\d+)\s*(pt|in|cm|mm|bp|pc|em)\s*$/.exec(s);
  if (!m) return null;
  const v = Number(m[2]) * (m[3] === "em" ? em : PT_PER[m[3]]);
  return m[1] === "-" ? -v : v;
}

/** The body of `\newcommand{\name}[n]{body}` (or \renewcommand, braces optional around the name). */
function macroBody(tex: string, name: string): string | null {
  const m = new RegExp(`\\\\(?:re)?newcommand\\*?\\s*\\{?\\\\${name}\\}?\\s*(?:\\[\\d\\])?\\s*\\{`).exec(tex);
  if (!m) return null;
  let depth = 1;
  for (let j = m.index + m[0].length; j < tex.length; j++) {
    if (tex[j] === "\\") j++;
    else if (tex[j] === "{") depth++;
    else if (tex[j] === "}" && --depth === 0) return tex.slice(m.index + m[0].length, j);
  }
  return null;
}

/** key=value options of a package or \geometry call. */
function keyValues(opts: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of opts.split(",")) {
    const [k, v] = part.split("=");
    if (k && v !== undefined) out.set(k.trim(), v.trim());
  }
  return out;
}

function clampToCalibration(width: number, cal: LineFitCalibration | null): number {
  if (!cal) return width;
  if (cal.max !== undefined && width >= cal.max) return cal.max - 0.05;
  if (cal.min !== undefined && width < cal.min) return cal.min;
  return width;
}

export function bulletLayout(preambleTex: string, calibration: LineFitCalibration | null = null): BulletLayout {
  const tex = stripComments(preambleTex);
  const assumptions: string[] = [];

  const cls = /\\documentclass\s*(?:\[([^\]]*)\])?\s*\{[^}]*\}/.exec(tex);
  const opts = cls?.[1] ?? "";
  const classSize = /\b12pt\b/.test(opts) ? 12 : /\b11pt\b/.test(opts) ? 11 : 10;
  if (!cls) assumptions.push("no \\documentclass, so 10pt article");
  const em = SIZES[classSize].normalsize;
  const paperWidth = /a4paper/.test(opts) ? 210 * PT_PER.mm : 8.5 * PT_PER.in;

  const item = macroBody(tex, "resumeItem");
  let fontSize = SIZES[classSize].normalsize;
  if (item) {
    const size = /\\(scriptsize|footnotesize|small|normalsize|large)\b/.exec(item);
    if (size) fontSize = SIZES[classSize][size[1]];
  } else assumptions.push("no \\resumeItem macro, so bullets in the normal size");
  const trailingSpace = !!item && /#1\s+\\vspace/.test(item);

  let textWidth: number;
  const geometry = [
    ...[...tex.matchAll(/\\usepackage\s*\[([^\]]*)\]\s*\{geometry\}/g)].map((m) => m[1]),
    ...[...tex.matchAll(/\\geometry\s*\{([^}]*)\}/g)].map((m) => m[1]),
  ].map(keyValues);
  const geo = (k: string) => {
    for (const g of [...geometry].reverse()) {
      const v = g.get(k);
      if (v !== undefined) return length(v, em);
    }
    return null;
  };
  const fullpage = /\\usepackage\s*(?:\[([^\]]*)\])?\s*\{fullpage\}/.exec(tex);
  if (geometry.length) {
    const width = geo("textwidth") ?? geo("width");
    const left = geo("left") ?? geo("lmargin") ?? geo("hmargin") ?? geo("margin");
    const right = geo("right") ?? geo("rmargin") ?? geo("hmargin") ?? geo("margin");
    if (width !== null) textWidth = width;
    else if (left !== null || right !== null) textWidth = paperWidth - (left ?? right ?? 0) - (right ?? left ?? 0);
    else {
      // geometry's own default: 70% of the paper width.
      textWidth = paperWidth * 0.7;
      assumptions.push("geometry without margins, so its default width");
    }
  } else if (fullpage) {
    textWidth = paperWidth - 2 * (/\bcm\b/.test(fullpage[1] ?? "") ? 1.5 * PT_PER.cm : PT_PER.in);
  } else textWidth = ARTICLE_WIDTH[classSize];

  for (const m of tex.matchAll(/\\(addtolength|setlength)\s*\{?\\textwidth\}?\s*\{([^}]*)\}/g)) {
    const v = length(m[2], em);
    if (v === null) {
      assumptions.push(`couldn't read \\${m[1]}{\\textwidth}{${m[2].trim()}}`);
      continue;
    }
    textWidth = m[1] === "addtolength" ? textWidth + v : v;
  }

  const indent = (name: string, level: number) => {
    const body = macroBody(tex, name);
    const margin = body && /leftmargin\s*=\s*([^,\]]+)/.exec(body);
    if (margin) {
      const v = length(margin[1], em);
      if (v !== null) return v;
      assumptions.push(`couldn't read ${name}'s leftmargin`);
    }
    if (!body) assumptions.push(`no \\${name} macro, so LaTeX's default indent`);
    return LEFTMARGIN[level];
  };
  const preambleWidth = textWidth - indent("resumeSubHeadingListStart", 0) - indent("resumeItemListStart", 1);

  return { fontSize, lineWidth: clampToCalibration(preambleWidth, calibration), preambleWidth, trailingSpace, assumptions };
}
