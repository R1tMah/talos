/**
 * What makes two applications the same for a re-run: company and position ignoring case and
 * surrounding spaces, and the applied day. Real repeats in a sheet share it, so they're
 * matched by count, not one to one.
 */
export function applicationKey(a) {
  return `${String(a.company).trim().toLowerCase()}|${String(a.position).trim().toLowerCase()}|${a.applied_date}`;
}
