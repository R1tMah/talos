import type { Mark } from "@/lib/searchTrackerSections";

/** Text with the parts a search matched in <mark>. `marks` are sorted and don't overlap. */
export function MarkedText({ text, marks, className }: { text: string; marks: readonly Mark[]; className?: string }) {
  if (!marks.length) return <>{text}</>;
  const parts = [];
  let at = 0;
  for (const [start, end] of marks) {
    if (start > at) parts.push(text.slice(at, start));
    parts.push(<mark key={start} className={className}>{text.slice(start, end)}</mark>);
    at = end;
  }
  parts.push(text.slice(at));
  return <>{parts}</>;
}
