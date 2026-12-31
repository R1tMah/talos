/**
 * In a message that lists several events, one that only says when it ends ("eat until
 * 2:15" after "run 1:15 to 1:45") starts when the event before it on the same day ended.
 * Done in code because the model doesn't always copy that time across.
 */
export function chainEventStarts<T extends { name: string; input: Record<string, unknown> }>(calls: T[]): T[] {
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
  // Only the event just before counts: if it has no end, there's nothing to chain from (the start is asked).
  let prev: { end: string | null; day: string | null } | null = null;
  return calls.map((c) => {
    if (c.name !== "add_event") return c;
    const day = text(c.input.date_text);
    const start = text(c.input.start_text);
    const end = text(c.input.end_text);
    const out = !start && end && prev?.end && prev.day === day ? { ...c, input: { ...c.input, start_text: prev.end } } : c;
    prev = { end, day };
    return out;
  });
}
