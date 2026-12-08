// Glyphs → TeX's paragraph material: unbreakable boxes (word pieces) and interword glue, in
// points, with the kerning, ligatures and space factors Computer Modern and plain TeX use.

import { CM_METRICS } from "./cmMetrics";
import type { Glyph, GlyphFont } from "./texGlyphs";

export type ParItem =
  | { kind: "box"; width: number; glyphs: number }
  | { kind: "glue"; width: number; stretch: number; shrink: number; breakable: boolean };

/** Symbols from other fonts, in 1/1000 em: cmsy's arrows, relations and braces, \_'s rule, \ldots. */
const SYMBOL_WIDTHS: Readonly<Record<string, number>> = {
  "∼": 778, "→": 1000, "←": 1000, "⇒": 1000, "×": 778, "·": 278, "≈": 778, "≤": 778, "≥": 778, "±": 778,
  "|": 278, "•": 500, "∘": 500, "\\": 500, "{": 500, "}": 500, _: 360, " ": 167, "…": 1334,
  "+": 778, "=": 778, "<": 778, ">": 778, "*": 500, "−": 778,
};

const TT_WIDTH = 525;
const LIGATURES: ReadonlyArray<[string, string]> = [["ffi", "ﬃ"], ["ffl", "ﬄ"], ["ff", "ﬀ"], ["fi", "ﬁ"], ["fl", "ﬂ"]];

/** Plain TeX's \sfcode: 0 leaves the space factor as it was. */
function sfcode(ch: string): number {
  if (/[A-Z]/.test(ch)) return 999;
  if (".?!".includes(ch)) return 3000;
  if (ch === ":") return 2000;
  if (ch === ";") return 1500;
  if (ch === ",") return 1250;
  if (")]’”".includes(ch)) return 0;
  return 1000;
}

/** Width of one same-font run, in 1/1000 em. */
function runWidth(text: string, font: GlyphFont): number {
  if (font === "tt") return [...text].length * TT_WIDTH;
  if (font === "sy") return [...text].reduce((w, c) => w + (SYMBOL_WIDTHS[c] ?? 500), 0);
  const m = CM_METRICS[font];
  let t = text;
  for (const [from, to] of LIGATURES) t = t.split(from).join(to);
  const chars = [...t];
  let w = 0;
  for (let i = 0; i < chars.length; i++) {
    w += m.widths[chars[i]] ?? 500;
    if (i + 1 < chars.length) w += m.kerns[chars[i] + chars[i + 1]] ?? 0;
  }
  return w;
}

function glue(font: GlyphFont, sf: number, size: number, breakable: boolean): ParItem {
  const em = size / 1000;
  if (font === "tt") return { kind: "glue", width: TT_WIDTH * em, stretch: 0, shrink: 0, breakable };
  const sp = CM_METRICS[font === "sy" ? "rm" : font].space;
  return {
    kind: "glue",
    width: (sp.width + (sf >= 2000 ? sp.extra : 0)) * em,
    stretch: ((sp.stretch * sf) / 1000) * em,
    shrink: ((sp.shrink * 1000) / sf) * em,
    breakable,
  };
}

/**
 * `size` is the font size in points: units are 1/1000 em of a 10pt design size scaled to it.
 * `trailingSpace` adds the interword space a template's \resumeItem leaves after the text.
 */
export function paragraphItems(glyphs: Glyph[], size: number, trailingSpace = false): ParItem[] {
  const out: ParItem[] = [];
  let sf = 1000;
  let i = 0;
  while (i < glyphs.length) {
    const g = glyphs[i];
    if (g.ch === " " || g.ch === " ") {
      out.push(glue(g.font, sf, size, g.ch === " "));
      sf = 1000;
      i++;
      continue;
    }
    let units = 0;
    let count = 0;
    while (i < glyphs.length && glyphs[i].ch !== " " && glyphs[i].ch !== " ") {
      const font = glyphs[i].font;
      let text = "";
      while (i < glyphs.length && glyphs[i].font === font && glyphs[i].ch !== " " && glyphs[i].ch !== " ") {
        const c = glyphs[i].ch;
        text += c;
        const code = font === "sy" ? 1000 : sfcode(c);
        if (code !== 0) sf = code > 1000 && sf < 1000 ? 1000 : code;
        i++;
      }
      units += runWidth(text, font);
      count += [...text].length;
    }
    out.push({ kind: "box", width: (units * size) / 1000, glyphs: count });
  }
  if (trailingSpace && out.length) out.push(glue("rm", sf, size, true));
  return out;
}
