import type { ImportRow } from "./applicationsImport";

/** One element of import_applications' p_rows. */
export const importRowArgs = (r: ImportRow) => ({ company: r.company, position: r.position, applied_date: r.date, status: r.status, link: r.link });
