// toPlainText(): the base resume as plain text, for Copy as prompt's base_text.
// Undoes the known escapes and strips macros. Never includes the header (contact details):
// it doesn't even take the header as input.

import { resolveSection } from "./generate";
import { stripCommentsTeX } from "./scan";
import type { Selection, SelectionEntry } from "./types";

const ESCAPED_CHARS = "%&#_${}";
/** Macros whose arguments are not text (lengths, environment names, options). */
const DROP_ARGS = new Set(["vspace", "hspace", "begin", "end", "label", "setlength", "addtolength"]);
/** Macros with a fixed number of arguments that may be separated by spaces or newlines. */
const FIXED_ARGS: Readonly<Record<string, number>> = { resumeSubheading: 4, resumeProjectHeading: 2, resumeItem: 1, href: 2 };

/** Read a balanced `{...}` at s[i]; escape-aware. Returns inner and end, or null. */
function group(s: string, i: number): { inner: string; end: number } | null {
  if (s[i] !== "{") return null;
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === "\\") j++;
    else if (s[j] === "{") depth++;
    else if (s[j] === "}" && --depth === 0) return { inner: s.slice(i + 1, j), end: j + 1 };
  }
  return null;
}

function skipWs(s: string, i: number): number {
  while (i < s.length && /\s/.test(s[i])) i++;
  return i;
}

/**
 * LaTeX → readable text: comments removed as TeX does first (so a `}` or a note inside a
 * comment never counts), then known escapes undone and macros stripped (text arguments kept).
 */
export function texToText(tex: string): string {
  const s = stripCommentsTeX(tex);
  let out = "";
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === "%") {
      const nl = s.indexOf("\n", i);
      i = nl < 0 ? s.length : nl;
      continue;
    }
    if (c === "\\") {
      const next = s[i + 1] ?? "";
      if (next === "\\") {
        out += "\n";
        i += 2;
        continue;
      }
      if (ESCAPED_CHARS.includes(next) && next !== "") {
        out += next;
        i += 2;
        continue;
      }
      if (next === "^" && s.startsWith("{}", i + 2)) {
        out += "^";
        i += 4;
        continue;
      }
      const m = /^[A-Za-z]+/.exec(s.slice(i + 1));
      if (!m) {
        out += next;
        i += 2;
        continue;
      }
      const name = m[0];
      let j = i + 1 + name.length;
      if (name === "textbackslash") {
        out += "\\";
        if (s.startsWith("{}", j)) j += 2;
        i = j;
        continue;
      }
      const fixed = FIXED_ARGS[name];
      const args: string[] = [];
      if (fixed) {
        for (let k = 0; k < fixed; k++) {
          const g = group(s, skipWs(s, j));
          if (!g) break;
          args.push(texToText(g.inner).trim());
          j = g.end;
        }
      } else {
        for (;;) {
          if (s[j] === "[") {
            const close = s.indexOf("]", j);
            if (close < 0) break;
            j = close + 1;
            continue;
          }
          const g = group(s, j);
          if (!g) break;
          args.push(DROP_ARGS.has(name) ? "" : texToText(g.inner));
          j = g.end;
        }
      }
      if (name === "href") out += args[1] ?? "";
      else if (name === "resumeSubheading" || name === "resumeProjectHeading") out += "\n" + args.filter((a) => a !== "").join(" | ") + "\n";
      else if (name === "resumeItem") out += "\n- " + (args[0] ?? "") + "\n";
      else if (name === "item") out += "\n";
      else out += args.join("");
      i = j;
      continue;
    }
    if (c === "$") {
      const close = s.indexOf("$", i + 1);
      if (close > i) {
        const math = s.slice(i + 1, close).trim();
        out += math === "\\sim" ? "~" : math === "\\rightarrow" ? "→" : math === "|" ? "|" : texToText(math);
        i = close + 1;
        continue;
      }
    }
    if (c === "{" || c === "}") {
      i++;
      continue;
    }
    if (c === "~") {
      out += " ";
      i++;
      continue;
    }
    if (s.startsWith("---", i)) {
      out += "—";
      i += 3;
      continue;
    }
    if (s.startsWith("--", i)) {
      out += "–";
      i += 2;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

/** Collapse spaces on each line, trim, and drop empty lines. */
function tidy(text: string): string {
  return text
    .split("\n")
    .map((l) => l.replace(/[ \t\r]+/g, " ").trim())
    .filter((l) => l !== "")
    .join("\n");
}

function bulletText(b: { body: string; format: string }): string {
  return tidy(b.format === "latex" ? texToText(b.body) : b.body).replace(/\n/g, " ");
}

function entryText(e: SelectionEntry): string {
  if (e.kind === "education") return tidy(texToText(e.rawTex ?? ""));
  const head = [e.title, e.kind === "experience" ? e.org : e.tech, e.datesText].filter((x): x is string => !!x && x.trim() !== "").join(" | ");
  return [head, ...e.bullets.map((b) => "- " + bulletText(b))].filter((l) => l !== "").join("\n");
}

/**
 * The resume as plain text, for Copy as prompt. Sections in order, each headed by its title in
 * capitals, entries separated by blank lines. No header or contact details, ever: only
 * template.sectionOrder is read.
 */
export function toPlainText(template: { sectionOrder: string[] }, selection: Selection): string {
  const order = selection.sectionOrder && selection.sectionOrder.length ? selection.sectionOrder : template.sectionOrder;
  const blocks: string[] = [];
  const done = new Set<string>();
  for (const item of order) {
    const s = resolveSection(item);
    if (!s || done.has(s.kind)) continue;
    done.add(s.kind);
    let body: string[];
    if (s.kind === "skills") {
      body = selection.skillLines.length ? [selection.skillLines.map((l) => `${l.category}: ${l.body}`).join("\n")] : [];
    } else {
      const kind = s.kind === "projects" ? "project" : s.kind;
      body = selection.entries.filter((e) => e.kind === kind).map(entryText).filter((t) => t !== "");
    }
    if (body.length) blocks.push(tidy(texToText(s.title)).toUpperCase() + "\n" + body.join("\n\n"));
  }
  return blocks.join("\n\n");
}
