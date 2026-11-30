// Escaping plain text into LaTeX, the reverse for bullets that use only the known escapes,
// and the editor's warnings. The table is the spec's "Escaping plain text" table.

/** One character of plain text → its LaTeX output. `->` is handled separately (two characters). */
export const ESCAPES: Readonly<Record<string, string>> = {
  "%": "\\%",
  "&": "\\&",
  "#": "\\#",
  "_": "\\_",
  "$": "\\$",
  "{": "\\{",
  "}": "\\}",
  "^": "\\^{}",
  "\\": "\\textbackslash{}",
  "~": "$\\sim$",
  "∼": "$\\sim$", // ∼ TILDE OPERATOR
  "→": "$\\rightarrow$", // → RIGHTWARDS ARROW
};

/** Non-ASCII characters that pass through unescaped and without a warning. */
export const PASS_THROUGH: ReadonlySet<string> = new Set([
  "“", // “
  "”", // ”
  "‘", // ‘
  "’", // ’ (also the typographic apostrophe)
  "–", // – en dash
  "—", // — em dash
]);

/** Escape plain text for LaTeX, per the spec's table. Pure and deterministic. */
export function escapePlain(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "-" && text[i + 1] === ">") {
      out += "$\\rightarrow$";
      i++;
      continue;
    }
    out += ESCAPES[c] ?? c;
  }
  return out;
}

/** Known escape sequences in LaTeX → plain text, longest first so prefixes don't shadow. */
const UNESCAPES: ReadonlyArray<[string, string]> = [
  ["\\textbackslash{}", "\\"],
  ["$\\rightarrow$", "→"],
  ["$\\sim$", "~"],
  ["\\^{}", "^"],
  ["\\%", "%"],
  ["\\&", "&"],
  ["\\#", "#"],
  ["\\_", "_"],
  ["\\$", "$"],
  ["\\{", "{"],
  ["\\}", "}"],
];

export type LatexToPlainResult = { ok: true; plain: string } | { ok: false; reason: string };

/**
 * Convert a raw LaTeX body to plain text, only when it uses nothing but the known escapes.
 * Refused (with a reason) on any other macro, math, an unescaped special character, or text
 * that would not round-trip, so that plainToLatex(plain) === body whenever ok is true.
 */
export function latexToPlain(body: string): LatexToPlainResult {
  let plain = "";
  let i = 0;
  outer: while (i < body.length) {
    for (const [tex, ch] of UNESCAPES) {
      if (body.startsWith(tex, i)) {
        plain += ch;
        i += tex.length;
        continue outer;
      }
    }
    const c = body[i];
    if (c === "\\") {
      const m = /^\\([A-Za-z]+|.)/.exec(body.slice(i));
      return { ok: false, reason: `It uses the macro \\${m ? m[1] : ""}, and converting it would change what you wrote.` };
    }
    if (c === "$") return { ok: false, reason: "It uses math ($...$), and converting it would change what you wrote." };
    if ("%&#_{}^~".includes(c)) return { ok: false, reason: `It has an unescaped ${c}, which LaTeX reads as a command character.` };
    if (c === "→" || c === "∼" || (c === "-" && body[i + 1] === ">")) {
      return { ok: false, reason: `It has ${c === "-" ? "->" : c} as typed text, which plain text would turn into a symbol.` };
    }
    plain += c;
    i++;
  }
  if (escapePlain(plain) !== body) return { ok: false, reason: "Converting it would not give back the same LaTeX." };
  return { ok: true, plain };
}

/** Plain → raw LaTeX: escape the text. The caller switches the bullet's format to 'latex'. */
export function plainToLatex(plain: string): string {
  return escapePlain(plain);
}

export interface NonAsciiWarning {
  char: string;
  /** For example "U+00E9". */
  codePoint: string;
  /** UTF-16 index of the first occurrence. */
  index: number;
  message: string;
}

/**
 * Characters outside ASCII that are neither passed through (curly quotes, en/em dash,
 * typographic apostrophe) nor converted (∼ and →). One warning per distinct character,
 * in order of first appearance. Use on plain text the user types.
 */
export function nonAsciiWarnings(text: string): NonAsciiWarning[] {
  const seen = new Set<string>();
  const out: NonAsciiWarning[] = [];
  let index = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0)!;
    if (cp > 0x7f && !PASS_THROUGH.has(ch) && ESCAPES[ch] === undefined && !seen.has(ch)) {
      seen.add(ch);
      const codePoint = "U+" + cp.toString(16).toUpperCase().padStart(4, "0");
      out.push({ char: ch, codePoint, index, message: `"${ch}" (${codePoint}) may not compile in Overleaf.` });
    }
    index += ch.length;
  }
  return out;
}

/** True when `body` ends in an odd run of backslashes, which would escape the `}` written after it. */
export function endsWithBackslash(body: string): boolean {
  const m = /\\+$/.exec(body);
  return !!m && m[0].length % 2 === 1;
}

/** True when the last line of `body` has an unescaped `%` comment, which would swallow a `}` written on that line. */
export function endsInComment(body: string): boolean {
  const last = body.slice(body.lastIndexOf("\n") + 1);
  for (let j = 0; j < last.length; j++) {
    if (last[j] === "\\") j++;
    else if (last[j] === "%") return true;
  }
  return false;
}

/**
 * Can `body` be written as `{body}` and read back as exactly that argument? Null when yes,
 * otherwise why not. Copy LaTeX is blocked on any non-null answer for a raw bullet.
 */
export function latexArgumentProblem(body: string): string | null {
  if (unbalancedBraceIndex(body) >= 0) return "The braces { } don't balance.";
  // A body ending in a comment gets its closing brace on the next line, so a backslash in the comment is harmless.
  if (!endsInComment(body) && endsWithBackslash(body)) return "It ends with a backslash, which would escape the closing brace.";
  return null;
}

/**
 * A link typed in the builder, made safe for `\href{...}`: an unescaped `%` or `#` gets a
 * backslash (hyperref reads `\%` and `\#` as the plain characters). Already-escaped ones stay.
 * Entry.url holds the link as written inside \href{} (TeX-ready), which is what parse() stores.
 */
export function escapeUrl(url: string): string {
  let out = "";
  for (let i = 0; i < url.length; i++) {
    const c = url[i];
    if (c === "\\") {
      out += c + (url[i + 1] ?? "");
      i++;
    } else out += c === "%" || c === "#" ? "\\" + c : c;
  }
  return out;
}

/** Why a url can't go inside `\href{...}` as written, or null when it can. */
export function urlProblem(url: string): string | null {
  if (escapeUrl(url) !== url) return "The link has an unescaped % or #; use escapeUrl() on what was typed.";
  if (unbalancedBraceIndex(url) >= 0 || endsWithBackslash(url)) return "The link's braces or backslashes don't balance.";
  return null;
}

export interface LatexWarning {
  code: "unbalanced-braces" | "unescaped-percent";
  message: string;
  /** UTF-16 index where the problem was found. */
  index: number;
}

/**
 * Brace balance of a raw LaTeX body. Escaped `\{`, `\}` and `\\` don't count, and an unescaped
 * `%` starts a comment that runs to the end of the line, as in LaTeX.
 * Returns the index of the first problem, or -1 when balanced.
 */
export function unbalancedBraceIndex(body: string): number {
  let depth = 0;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === "\\") {
      i++;
      continue;
    }
    if (c === "%") {
      const nl = body.indexOf("\n", i);
      if (nl < 0) break;
      i = nl;
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth < 0) return i;
    }
  }
  return depth === 0 ? -1 : body.length;
}

/** Warnings the editor shows for a raw LaTeX body: unbalanced braces, and any unescaped `%`. */
export function latexWarnings(body: string): LatexWarning[] {
  const out: LatexWarning[] = [];
  const bad = unbalancedBraceIndex(body);
  if (bad >= 0) out.push({ code: "unbalanced-braces", message: "The braces { } don't balance. Copy LaTeX is blocked until they do.", index: bad });
  else if (!endsInComment(body) && endsWithBackslash(body)) out.push({ code: "unbalanced-braces", message: "It ends with a backslash, which would escape the closing brace. Copy LaTeX is blocked until it doesn't.", index: body.length - 1 });
  for (let i = 0; i < body.length; i++) {
    if (body[i] === "\\") {
      i++;
      continue;
    }
    if (body[i] === "%") {
      out.push({ code: "unescaped-percent", message: "An unescaped % comments out the rest of the line. Write \\% for a percent sign.", index: i });
      break;
    }
  }
  return out;
}
