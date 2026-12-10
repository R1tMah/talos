/**
 * The seed's database for the real project. Inserts go through `asUser`, a client signed in
 * as the demo user, so RLS holds every row to that user and the triggers (stored targets,
 * category checks, status names) read the demo user's own settings and lists, not the
 * owner's. Deletes and counts need the service key (`admin`): the app grants no deletes,
 * since it only ever soft-deletes.
 */
export function supabaseAdapter({ admin, asUser }) {
  const fail = (table, error) => Object.assign(new Error(`${table}: ${error.message}`), { code: error.code });
  return {
    async insert(table, rows) {
      const { error } = await asUser.from(table).insert(rows);
      if (error) throw fail(table, error);
    },
    async deleteRows(table, filter) {
      let q = admin.from(table).delete({ count: "exact" });
      for (const [column, value] of Object.entries(filter)) q = q.eq(column, value);
      const { error, count } = await q;
      if (error) throw fail(table, error);
      return count ?? 0;
    },
    async countRows(table, filter) {
      let q = admin.from(table).select("*", { count: "exact", head: true });
      for (const [column, value] of Object.entries(filter)) q = q.eq(column, value);
      const { error, count } = await q;
      if (error) throw fail(table, error);
      return count ?? 0;
    },
  };
}
