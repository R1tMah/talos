/** The identity of a round: company ignoring case and surrounding spaces, kind, date. */
export function roundKey(r) {
  return `${String(r.company).trim().toLowerCase()}|${r.kind}|${r.date}`;
}
