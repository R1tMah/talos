export interface Folded {
  /** Lowercase letters and digits, accents dropped, every run of anything else one space. */
  text: string;
  /** For each char of `text`, the [start, end) it came from in the original, for highlighting. */
  from: [number, number][];
  /** Where words start in `text`: after a space, and at a capital after a lowercase ("LeetCode"). */
  starts: Set<number>;
}

/**
 * Text as search compares it: "Café-Log" and "cafe log" fold the same, and each folded char
 * remembers where it came from, so a match can be highlighted in the text as written.
 */
export function foldForSearch(original: string): Folded {
  const out: string[] = [];
  const from: [number, number][] = [];
  const starts = new Set<number>();
  let prevLower = false;
  let i = 0;
  for (const ch of original) {
    const end = i + ch.length;
    const base = ch.normalize("NFD").replace(/\p{M}/gu, "");
    if (/^[\p{L}\p{N}]+$/u.test(base)) {
      const upper = base !== base.toLowerCase();
      if (!out.length || out[out.length - 1] === " " || (upper && prevLower)) starts.add(out.length);
      for (const c of base.toLowerCase()) {
        out.push(c);
        from.push([i, end]);
      }
      prevLower = !upper && base !== base.toUpperCase();
    } else {
      if (out.length && out[out.length - 1] !== " ") {
        out.push(" ");
        from.push([i, end]);
      }
      prevLower = false;
    }
    i = end;
  }
  if (out[out.length - 1] === " ") {
    out.pop();
    from.pop();
  }
  return { text: out.join(""), from, starts };
}
