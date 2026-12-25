const PAGE = 1000;

/**
 * takeSnapshot's reader over a Supabase project, with its secret key. Read-only by
 * construction: rows go through PostgREST GETs (.select), which PostgREST runs in a READ ONLY
 * transaction, and files through the Storage list API. No insert, update, upsert, delete, rpc,
 * upload, move or remove is called anywhere in scripts/snapshot (tests/unit/snapshotCounts.test.ts
 * fails if one appears).
 *
 * Tables are read page by page, not in one transaction: take a snapshot while nobody is writing.
 */
export function supabaseReader(client, source) {
  return {
    source,
    async rows(table, columns, user, key) {
      const out = [];
      // A total order, so pages neither skip nor repeat a row.
      const order = [...new Set(["user_id", ...key])];
      for (let from = 0; ; from += PAGE) {
        let q = client.from(table).select(columns.join(","));
        if (user) q = q.eq("user_id", user);
        for (const c of order) q = q.order(c, { ascending: true });
        const { data, error } = await q.range(from, from + PAGE - 1);
        if (error) {
          if (error.code === "PGRST205" || error.code === "42P01") return null;
          throw new Error(`${table}: ${error.message}`);
        }
        out.push(...data);
        if (data.length < PAGE) return out;
      }
    },
    async objects(user, referenced) {
      const { data: buckets, error } = await client.storage.listBuckets();
      if (error) throw new Error(`storage buckets: ${error.message}`);
      const out = [];
      for (const { id: bucket } of buckets) {
        const found = await walk(client, bucket, user ?? "");
        out.push(...found.map((name) => ({ bucket, name })));
      }
      if (user) {
        // Files from before per-user folders sit under an item's id. Look for each one a row of
        // this user's names, in its own folder.
        const seen = new Set(out.map((o) => `${o.bucket}/${o.name}`));
        for (const r of referenced) {
          if (r.user !== user || seen.has(`${r.bucket}/${r.path}`)) continue;
          const slash = r.path.lastIndexOf("/");
          const files = await listAll(client, r.bucket, slash < 0 ? "" : r.path.slice(0, slash));
          const base = r.path.slice(slash + 1);
          if (files.some((f) => f.id !== null && f.name === base)) {
            out.push({ bucket: r.bucket, name: r.path });
            seen.add(`${r.bucket}/${r.path}`);
          }
        }
      }
      return out;
    },
  };
}

async function walk(client, bucket, prefix) {
  const names = [];
  for (const item of await listAll(client, bucket, prefix)) {
    const full = prefix ? `${prefix}/${item.name}` : item.name;
    if (item.id === null) names.push(...(await walk(client, bucket, full)));
    else names.push(full);
  }
  return names;
}

async function listAll(client, bucket, prefix) {
  const items = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await client.storage.from(bucket).list(prefix, { limit: PAGE, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(`storage ${bucket}/${prefix}: ${error.message}`);
    items.push(...data);
    if (data.length < PAGE) return items;
  }
}
