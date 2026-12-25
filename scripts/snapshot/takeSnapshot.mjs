import { hash as digest } from "node:crypto";
import { snapshotTables } from "./snapshotTables.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UNATTRIBUTED = "(unattributed)";

const hash = (parts) => digest("sha256", JSON.stringify(parts)).slice(0, 32);

/**
 * Per user and table: live and soft-deleted counts, and each row's stable reference hashed
 * (user_id, key, created_at, file path), keyed by its key. Per user: stored files, counted by
 * bucket and hashed by bucket/name (names never leave the database in clear).
 *
 * reader: { source, rows(table, columns, user, key), objects(user, referenced) } (pgliteReader,
 * supabaseReader). rows returns null when the table doesn't exist there yet, and throws on any
 * other failure, so a snapshot is whole or not written.
 *
 * @param {any} reader
 * @param {{ user?: string | null }} [options]
 */
export async function takeSnapshot(reader, { user = null } = {}) {
  if (user !== null && !UUID.test(user)) throw new Error("--user must be a user id.");
  /** @type {Record<string, any>} */
  const tables = {};
  const referenced = [];
  for (const table of snapshotTables) {
    const columns = [...new Set([...table.key, "user_id", table.created, table.deleted, table.path?.column].filter(Boolean))];
    const rows = await reader.rows(table.name, columns, user, table.key);
    if (rows === null) {
      tables[table.name] = { missing: true };
      continue;
    }
    /** @type {Record<string, any>} */
    const users = {};
    for (const row of rows) {
      const u = (users[row.user_id] ??= { live: 0, deleted: 0, refs: {} });
      const deleted = table.deleted !== null && row[table.deleted] !== null;
      if (deleted) u.deleted += 1;
      else u.live += 1;
      const key = table.key.map((k) => String(row[k])).join("/");
      const path = table.path ? row[table.path.column] ?? null : null;
      u.refs[key] = [hash([row.user_id, key, table.created ? row[table.created] : null, path]), deleted ? 1 : 0];
      if (path) referenced.push({ bucket: table.path.bucket, path, user: row.user_id });
    }
    tables[table.name] = { users: sortKeys(users) };
  }

  // A file belongs to the user whose row points at it, else to the user its first folder names
  // (every upload since 20261212100000_user_storage), else to no one we can tell.
  const ownerOf = new Map(referenced.map((r) => [`${r.bucket}/${r.path}`, r.user]));
  /** @type {Record<string, any>} */
  const storage = {};
  for (const o of await reader.objects(user, referenced)) {
    const full = `${o.bucket}/${o.name}`;
    const first = o.name.split("/")[0];
    const owner = ownerOf.get(full) ?? (UUID.test(first) ? first : UNATTRIBUTED);
    if (user !== null && owner !== user) continue;
    const s = (storage[owner] ??= { count: 0, buckets: {}, objects: [] });
    s.count += 1;
    s.buckets[o.bucket] = (s.buckets[o.bucket] ?? 0) + 1;
    s.objects.push(hash([full]));
  }
  for (const s of Object.values(storage)) {
    s.objects.sort();
    s.buckets = sortKeys(s.buckets);
  }

  return {
    tool: "snapshot-counts",
    format: 1,
    taken_at: new Date().toISOString(),
    source: reader.source,
    scope: user ?? "all",
    tables,
    storage: sortKeys(storage),
  };
}

function sortKeys(o) {
  return Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}
