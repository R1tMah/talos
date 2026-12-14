import { isStagingUrl } from "../lib/staging.mjs";
import { OWNED_TABLES } from "./ownedTables.mjs";

const OWNER_ID = "440421a2-aa8b-4990-875e-f1433dd8be01";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// A row still referenced by another (23503), or a list entry a row still names (23514):
// the other table's turn comes later in the pass, so try again after it.
const LATER = new Set(["23503", "23514"]);
// The service key can't delete from these (their migrations revoke it). The demo user has
// extension rows only after pairing the Chrome extension, and those stay; custom tools are
// the owner's alone.
const NO_SERVICE_KEY = new Set(["custom_tools", "extension_capture_actions", "extension_tokens"]);

/**
 * Deletes every row the demo user owns, in every user-owned table (or just `tables`), and
 * nothing else: the only filter ever passed is { user_id: demoId }. Refuses no id at all, and
 * the owner's id unless `ownerOn` is the staging project's URL (the owner's staging account,
 * seeded with --staging --owner), before touching anything. `db.deleteRows(table, filter)`
 * returns how many rows went.
 * @param {{ deleteRows: (table: string, filter: { user_id: string }) => Promise<number> }} db
 * @param {string | undefined} demoId
 * @param {{ tables?: string[], ownerOn?: string }} [options]
 */
export async function resetDemoUser(db, demoId, { tables = OWNED_TABLES, ownerOn } = {}) {
  if (typeof demoId !== "string" || !UUID.test(demoId)) throw new Error("Refusing to reset: no demo user id.");
  if (demoId.toLowerCase() === OWNER_ID && !isStagingUrl(ownerOn)) throw new Error("Refusing to reset: that id is the owner's, and the target isn't staging.");
  const unknown = tables.filter((t) => !OWNED_TABLES.includes(t));
  if (unknown.length) throw new Error(`Refusing to reset: ${unknown.join(", ")} isn't a user-owned table.`);

  const deleted = {};
  let left = tables.filter((t) => !NO_SERVICE_KEY.has(t));
  while (left.length) {
    const retry = [];
    let lastError = null;
    for (const table of left) {
      try {
        const n = await db.deleteRows(table, { user_id: demoId });
        if (n) deleted[table] = n;
      } catch (e) {
        if (!LATER.has(e.code)) throw e;
        retry.push(table);
        lastError = e;
      }
    }
    if (retry.length === left.length) throw new Error(`Reset stuck on ${retry.join(", ")}: ${lastError.message}`);
    left = retry;
  }
  return deleted;
}
