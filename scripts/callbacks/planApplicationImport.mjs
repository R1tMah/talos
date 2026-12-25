import { applicationKey } from "./applicationKey.mjs";

/**
 * What an import would do with each application, given the account's live applications. The
 * sheet repeats some (same company, position and day: separate applications), so matching is
 * by count: if the file has three of one and the account two, the first two in file order are
 * there (taking the account's rows oldest first) and the third is added. A re-run adds nothing.
 * `ids` maps each matched file key to the account's row, for linking callbacks.
 */
export function planApplicationImport(applications, existing) {
  const pool = new Map();
  for (const e of [...existing].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))) {
    const k = applicationKey(e);
    if (!pool.has(k)) pool.set(k, []);
    pool.get(k).push(e.id);
  }
  const ids = new Map();
  const steps = applications.map((app) => {
    const id = pool.get(applicationKey(app))?.shift();
    if (id) {
      ids.set(app.key, id);
      return { type: "skip", app, id };
    }
    return { type: "add", app };
  });
  return { steps, ids };
}
