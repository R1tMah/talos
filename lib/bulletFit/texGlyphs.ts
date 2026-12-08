// A bullet's LaTeX as the characters TeX would set, each with its font, for the line-fit
// estimate. Not a TeX interpreter: it knows the markup bullets use (bold, italics, links,
// escapes, a little math) and keeps the text of anything else.

export type GlyphFont = "rm" | "bx" | "it" | "tt" | "sy";

/**
 * One character as set. " " is a breakable interword space, " " a tie (`~`). Font "sy"
 * holds symbols from math or other fonts (∼ → | \ { } _ … and thin spaces), whose widths
 * don't depend on the text font.
 */
export interface Glyph {
  ch: string;
  font: GlyphFont;
}

/** Control symbols that print a character of the current font. */
const TEXT_SYMBOLS: Readonly<Record<string, string>> = { "%": "%", "&": "&", "#": "#", $: "$" };

/** Control symbols that print from another font, as "sy" glyphs. */
const OTHER_SYMBOLS: Readonly<Record<string, string>> = { _: "_", "{": "{", "}": "}", ",": " " };

const WORDS: Readonly<Record<string, { ch: string; font?: "sy" }>> = {
  textbackslash: { ch: "\\", font: "sy" },
  textbar: { ch: "|", font: "sy" },
  textasciitilde: { ch: "∼", font: "sy" },
  textasciicircum: { ch: "^" },
  ldots: { ch: "…", font: "sy" },
  dots: { ch: "…", font: "sy" },
  textendash: { ch: "–" },
  textemdash: { ch: "—" },
  textquotedblleft: { ch: "“" },
  textquotedblright: { ch: "”" },
  textquoteleft: { ch: "‘" },
  textquoteright: { ch: "’" },
  slash: { ch: "/" },
  LaTeX: { ch: "LaTeX" },
  TeX: { ch: "TeX" },
};

const MATH: Readonly<Record<string, string>> = {
  sim: "∼", rightarrow: "→", to: "→", leftarrow: "←", Rightarrow: "⇒", times: "×", cdot: "·", approx: "≈",
  le: "≤", leq: "≤", ge: "≥", geq: "≥", pm: "±", mid: "|", vert: "|", bullet: "•", circ: "∘",
};

const FONT_ARG: Readonly<Record<string, GlyphFont>> = {
  textbf: "bx", textit: "it", emph: "it", textsl: "it", texttt: "tt", textrm: "rm", textmd: "rm", textup: "rm", textnormal: "rm",
};

const FONT_SWITCH: Readonly<Record<string, GlyphFont>> = {
  bfseries: "bx", bf: "bx", itshape: "it", it: "it", em: "it", slshape: "it", sl: "it", ttfamily: "tt", tt: "tt",
  normalfont: "rm", rmfamily: "rm", mdseries: "rm", upshape: "rm", rm: "rm",
};

/** Macros whose arguments are never printed text. */
const DROP_ARGS = new Set(["vspace", "hspace", "label", "setlength", "addtolength", "color", "hypersetup", "footnote", "phantom", "vphantom"]);

/** OT1 prints these ASCII characters as other glyphs. */
const OT1: Readonly<Record<string, string>> = { '"': "”", "'": "’", "`": "‘", "<": "¡", ">": "¿", "|": "—" };

/** The index just past a balanced `{...}` at s[i], or -1. Escaped braces don't count. */
function groupEnd(s: string, i: number): number {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === "\\") j++;
    else if (s[j] === "{") depth++;
    else if (s[j] === "}" && --depth === 0) return j + 1;
  }
  return -1;
}

function skipSpaces(s: string, i: number): number {
  while (i < s.length && /\s/.test(s[i])) i++;
  return i;
}

export function texGlyphs(tex: string): Glyph[] {
  const out: Glyph[] = [];
  const put = (ch: string, font: GlyphFont) => {
    if (ch === " " && (out.length === 0 || out[out.length - 1].ch === " ")) return;
    for (const c of ch) out.push({ ch: c, font });
  };

  /** Sets s[from, to) in `font`, with font switches lasting to the end of their group. */
  const run = (s: string, from: number, to: number, start: GlyphFont) => {
    const stack: GlyphFont[] = [];
    let font = start;
    let i = from;
    while (i < to) {
      const c = s[i];
      if (c === "%") {
        const nl = s.indexOf("\n", i);
        i = nl < 0 || nl > to ? to : nl + 1;
        continue;
      }
      if (/\s/.test(c)) {
        put(" ", font);
        i = skipSpaces(s, i);
        continue;
      }
      if (c === "{") {
        stack.push(font);
        i++;
        continue;
      }
      if (c === "}") {
        font = stack.pop() ?? font;
        i++;
        continue;
      }
      if (c === "~") {
        put(" ", font);
        i++;
        continue;
      }
      if (c === "$") {
        const close = s.indexOf("$", i + 1);
        const end = close < 0 || close >= to ? to : close;
        math(s.slice(i + 1, end), font);
        i = end + 1;
        continue;
      }
      if (c === "\\") {
        i = command(s, i, to, font, (f) => (font = f));
        continue;
      }
      if (c === "-" && s[i + 1] === "-") {
        const em = s[i + 2] === "-";
        put(font === "tt" ? (em ? "---" : "--") : em ? "—" : "–", font);
        i += em ? 3 : 2;
        continue;
      }
      if ((c === "`" || c === "'") && s[i + 1] === c && font !== "tt") {
        put(c === "`" ? "“" : "”", font);
        i += 2;
        continue;
      }
      if (c === "→" || c === "∼") put(c, "sy");
      else put(font === "tt" ? c : OT1[c] ?? c, font);
      i++;
    }
  };

  /** Reads one command at s[i] (a backslash); returns where reading continues. */
  const command = (s: string, i: number, to: number, font: GlyphFont, setFont: (f: GlyphFont) => void): number => {
    const next = s[i + 1] ?? "";
    if (!/[A-Za-z]/.test(next)) {
      if (next in TEXT_SYMBOLS) put(TEXT_SYMBOLS[next], font);
      else if (next in OTHER_SYMBOLS) put(OTHER_SYMBOLS[next], "sy");
      else if (next === "\\" || next === " " || next === "\n") put(" ", font);
      else if (next === "^" && s.startsWith("{}", i + 2)) return put("^", font), i + 4;
      // Accents (\' \" \^ ...), \- and \/ add nothing of their own.
      return i + 2;
    }
    const name = /^[A-Za-z]+/.exec(s.slice(i + 1, to))![0];
    let j = i + 1 + name.length;
    const word = WORDS[name];
    if (word) {
      put(word.ch, word.font ?? font);
      j = skipSpaces(s, j);
      return s.startsWith("{}", j) ? j + 2 : j;
    }
    if (name in FONT_SWITCH) {
      setFont(FONT_SWITCH[name]);
      return skipSpaces(s, j);
    }
    j = skipSpaces(s, j);
    const args: [number, number][] = [];
    for (;;) {
      if (s[j] === "[") {
        const close = s.indexOf("]", j);
        if (close < 0) break;
        j = close + 1;
        continue;
      }
      if (s[j] !== "{") break;
      const end = groupEnd(s, j);
      if (end < 0 || end > to) break;
      args.push([j + 1, end - 1]);
      j = end;
      if (name in FONT_ARG || name === "underline" || name === "url" || (name === "href" && args.length === 2)) break;
    }
    if (DROP_ARGS.has(name)) return j;
    if (name === "href") {
      if (args[1]) run(s, args[1][0], args[1][1], font);
      return j;
    }
    if (name === "url") {
      if (args[0]) for (const c of s.slice(args[0][0], args[0][1])) put(c, "tt");
      return j;
    }
    const argFont = FONT_ARG[name] ?? font;
    for (const [a, b] of args) run(s, a, b, argFont);
    return j;
  };

  /** Inline math: known symbols, digits and letters; spacing and scripts are ignored. */
  const math = (m: string, font: GlyphFont) => {
    for (let i = 0; i < m.length; ) {
      const c = m[i];
      if (c === "\\") {
        const name = /^[A-Za-z]+/.exec(m.slice(i + 1))?.[0];
        if (!name) {
          const sym = m[i + 1] ?? "";
          if (sym in TEXT_SYMBOLS) put(TEXT_SYMBOLS[sym], "rm");
          else if (sym in OTHER_SYMBOLS) put(OTHER_SYMBOLS[sym], "sy");
          i += 2;
          continue;
        }
        if (MATH[name]) put(MATH[name], "sy");
        else if (FONT_ARG[name] || name === "mathrm" || name === "mathbf" || name === "text") {
          const end = groupEnd(m, skipSpaces(m, i + 1 + name.length));
          if (end > 0) {
            run(m, m.indexOf("{", i) + 1, end - 1, name === "mathbf" ? "bx" : FONT_ARG[name] ?? font);
            i = end;
            continue;
          }
        }
        i += 1 + name.length;
        continue;
      }
      if (/[0-9.,;:!?()[\]/]/.test(c)) put(c, "rm");
      else if (/[A-Za-z]/.test(c)) put(c, "it");
      else if (c === "|" || "+-=<>*".includes(c)) put(c === "-" ? "−" : c, "sy");
      i++;
    }
  };

  run(tex, 0, tex.length, "rm");
  while (out.length && out[out.length - 1].ch === " ") out.pop();
  return out;
}
