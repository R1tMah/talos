export function rowsOrThrow<T>(res: { data: T[] | null; error: unknown }): T[] {
  if (res.error || !res.data) throw new Error("export query failed");
  return res.data;
}
