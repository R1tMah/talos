const NAME = /^[a-z_]+$/;

/**
 * takeSnapshot's reader over a local PGlite copy (scripts/db-local), for the check. Runs only
 * selects. Timestamps come back through to_json, as PostgREST encodes them, so a value reads
 * the same here as through supabaseReader.
 */
export function pgliteReader(db) {
  return {
    source: "pglite",
    async rows(table, columns, user) {
      for (const c of [table, ...columns]) if (!NAME.test(c)) throw new Error(`Bad name: ${c}`);
      const cols = columns.map((c) => `to_json(${c}) #>> '{}' as ${c}`).join(", ");
      // Asked first rather than caught: a failed select would abort the caller's transaction.
      const exists = await db.query("select to_regclass($1) is not null as e", [`public.${table}`]);
      if (!exists.rows[0].e) return null;
      return (await db.query(`select ${cols} from public.${table}${user ? " where user_id = $1" : ""}`, user ? [user] : [])).rows;
    },
    async objects() {
      // Filtered to the user by takeSnapshot, which knows which old-path files are theirs.
      return (await db.query("select bucket_id as bucket, name from storage.objects")).rows;
    },
  };
}
