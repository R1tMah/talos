/** The loaders give null on a failed read; an export has to fail instead of coming out empty. */
export function must<T>(v: T | null): T {
  if (v == null) throw new Error("export read failed");
  return v;
}
