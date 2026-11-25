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
 */
export function readGroup(s: string, i: number, limit = s.length): Group {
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
    if (c === "\n") {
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
