/** A note needs some text (spaces alone don't count); a new one needs its date. */
export function validateWeightNote(v: Record<string, unknown>, isNew: boolean) {
  if (!String(v.body ?? "").trim()) return "Write something first.";
  if (isNew && !v.date) return "Date is required.";
  return null;
}
