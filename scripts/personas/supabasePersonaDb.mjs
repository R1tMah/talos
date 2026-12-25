/** A persona's database on the real project: everything through `asUser`, signed in as the persona, so RLS applies. */
export function supabasePersonaDb(asUser) {
  return {
    async rpc(fn, args) {
      const { data, error } = await asUser.rpc(fn, args);
      if (error) throw new Error(`${fn}: ${error.message}`);
      return data;
    },
    async rows(table) {
      const { data, error } = await asUser.from(table).select("*");
      if (error) throw new Error(`${table}: ${error.message}`);
      return data;
    },
    async upload(bucket, path, bytes, type) {
      const { error } = await asUser.storage.from(bucket).upload(path, bytes, { contentType: type });
      if (error) throw new Error(`upload to ${bucket}: ${error.message}`);
    },
  };
}
