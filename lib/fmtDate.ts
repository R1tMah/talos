/** "Oct 5, 2026" for "2026-10-05". Noon, so no timezone moves it to another day. */
export const fmtDate = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
