// Low-level helpers for reading LaTeX by counting braces, not lines.

/** Lines that start one of these mean an argument still open has run past its end. */
const STRUCTURAL_LINE =
  /^[ \t]*(?:\\resumeItem(?![A-Za-z])|\\resumeItemListStart|\\resumeItemListEnd|\\resumeSubheading|\\resumeProjectHeading|\\resumeSubHeadingListStart|\\resumeSubHeadingListEnd|\\section(?![A-Za-z])|section\*?\{|\\end\{document\}|\\begin\{itemize\}|\\end\{itemize\})/;

export type Group = { ok: true; inner: string; start: number; end: number } | { ok: false; end: number };

/**
 * Read a `{...}` group starting at s[i] === '{', counting braces. Escaped characters
 * (`\{`, `\}`, `\\`) don't count, and an unescaped `%` comment runs to the end of the line.
 * A closing brace on a later line is fine, but if a line that starts a structural macro
 * (another \resumeItem, a list end, a heading, a section) arrives first, or `limit` is reached,
 * the group is unbalanced: returns ok:false with `end` at the start of that line.
 * On success `inner` is the text between the braces and `end` is the index after `}`.
 * With `structural` false, only braces count (used to skip an unknown macro's argument whole,
 * even when it wraps \resumeItem lines).
 */
export function readGroup(s: string, i: number, limit = s.length, structural = true): Group {
  if (s[i] !== "{") return { ok: false, end: i };
  let depth = 0;
  for (let j = i; j < limit; j++) {
    const c = s[j];
    if (c === "\\") {
      j++;
      continue;
    }
    if (c === "%") {
      const nl = s.indexOf("\n", j);
      if (nl < 0 || nl >= limit) return { ok: false, end: limit };
      j = nl - 1;
      continue;
    }
    if (c === "\n" && structural) {
      const lineEnd = s.indexOf("\n", j + 1);
      const line = s.slice(j + 1, lineEnd < 0 ? limit : Math.min(lineEnd, limit));
      if (STRUCTURAL_LINE.test(line)) return { ok: false, end: j + 1 };
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return { ok: true, inner: s.slice(i + 1, j), start: i, end: j + 1 };
    }
  }
  return { ok: false, end: limit };
}

/** Skip spaces, tabs, newlines and `%` comments. Returns the next index. */
export function skipSpace(s: string, i: number, limit = s.length): number {
  while (i < limit) {
    const c = s[i];
    if (c === " " || c === "\t" || c === "\n" || c === "\r") i++;
    else if (c === "%") {
      const nl = s.indexOf("\n", i);
      i = nl < 0 ? limit : nl + 1;
    } else break;
  }
  return Math.min(i, limit);
}

/** Read the control word at s[i] === '\\'. Returns its name ("" for none) and the index after it. */
export function readMacro(s: string, i: number): { name: string; end: number } {
  const m = /^\\([A-Za-z]+|.?)/.exec(s.slice(i, i + 64));
  const name = m ? m[1] : "";
  return { name, end: i + 1 + name.length };
}

/**
 * If `text` (trimmed) is exactly `\<macro>{inner}`, return inner; otherwise null.
 * Used for `\textbf{dates}`, `\underline{name}` and the like.
 */
export function unwrap(text: string, macro: string): string | null {
  const t = text.trim();
  const head = "\\" + macro;
  if (!t.startsWith(head) || /[A-Za-z]/.test(t[head.length] ?? "")) return null;
  const g = readGroup(t, skipSpace(t, head.length));
  if (!g.ok || t.slice(g.end).trim() !== "") return null;
  return g.inner;
}

/** True when the `%` comment state at `pos` says this position is inside a comment. */
export function inComment(s: string, pos: number): boolean {
  const lineStart = s.lastIndexOf("\n", pos - 1) + 1;
  for (let j = lineStart; j < pos; j++) {
    if (s[j] === "\\") j++;
    else if (s[j] === "%") return true;
  }
  return false;
}

/** Every line with its `%` comment removed (escape-aware: `\%` is kept), as TeX reads it. */
export function stripComments(s: string): string {
  return s
    .split("\n")
    .map((line) => {
      for (let j = 0; j < line.length; j++) {
        if (line[j] === "\\") j++;
        else if (line[j] === "%") return line.slice(0, j);
      }
      return line;
    })
    .join("\n");
}

/**
 * Comments removed the way TeX reads them: from an unescaped `%` through the end of the line,
 * the line break, and the next line's leading spaces. So `Type%` then `Script` on the next
 * line reads as `TypeScript`.
 */
export function stripCommentsTeX(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") {
      out += c + (s[i + 1] ?? "");
      i++;
    } else if (c === "%") {
      let j = s.indexOf("\n", i);
      if (j < 0) break;
      j++;
      while (j < s.length && (s[j] === " " || s[j] === "\t")) j++;
      i = j - 1;
    } else out += c;
  }
  return out;
}

/**
 * What LaTeX reads, with layout removed. One rule, used for the golden comparison and for
 * matching bullets across files:
 * - comments go as stripCommentsTeX describes;
 * - outside any braces (depth 0: the structural macros) whitespace is layout and dropped;
 * - inside braces, a run of whitespace with a blank line is a paragraph break ("\n\n") and any
 *   other run is one space;
 * - whitespace just inside an argument's outer braces is dropped, as the importer trims bullets.
 * `startDepth` 1 reads `s` as the inside of one argument (a bullet body).
 */
export function texReading(s: string, startDepth = 0): string {
  const t = stripCommentsTeX(s);
  let out = "";
  let depth = startDepth;
  let pending = "";
  let justOpened = startDepth === 1;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (c === " " || c === "\t" || c === "\n" || c === "\r") {
      let j = i;
      let breaks = 0;
      while (j < t.length && (t[j] === " " || t[j] === "\t" || t[j] === "\n" || t[j] === "\r")) {
        if (t[j] === "\n") breaks++;
        j++;
      }
      i = j - 1;
      if (depth > 0 && !justOpened) pending = breaks >= 2 || pending === "\n\n" ? "\n\n" : " ";
      continue;
    }
    if (!(c === "}" && depth === 1)) out += pending;
    pending = "";
    justOpened = false;
    if (c === "\\") {
      out += c + (t[i + 1] ?? "");
      i++;
    } else if (c === "{") {
      depth++;
      out += c;
      justOpened = depth === 1;
    } else if (c === "}") {
      depth = Math.max(0, depth - 1);
      out += c;
    } else out += c;
  }
  return out;
}

/** The first `needle` at or after `from` that isn't inside a `%` comment, or -1. */
export function findUncommented(s: string, needle: string, from: number): number {
  let i = s.indexOf(needle, from);
  while (i >= 0 && inComment(s, i)) i = s.indexOf(needle, i + 1);
  return i;
}

/** Index → 1-based line number, via a precomputed table of line starts. */
export function lineIndex(s: string): (pos: number) => number {
  const starts = [0];
  for (let i = 0; i < s.length; i++) if (s[i] === "\n") starts.push(i + 1);
  return (pos: number) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= pos) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

/** The first `n` characters of `text` on one line, for reports. */
export function excerpt(text: string, n = 80): string {
  const one = text.replace(/\s+/g, " ").trim();
  return one.length > n ? one.slice(0, n - 1) + "…" : one;
}
