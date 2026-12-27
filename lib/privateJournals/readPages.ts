/** Every row a keyset-paged read returns, 500 at a time by id. Throws when a page fails. */
export async function readPages<T extends { id: string }>(read: (after: string) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let after = "00000000-0000-0000-0000-000000000000"; ;) {
    const { data, error } = await read(after);
    if (error || !data) throw new Error("private journals: a read failed");
    out.push(...data);
    if (data.length < 500) return out;
    after = data[data.length - 1].id;
  }
}
