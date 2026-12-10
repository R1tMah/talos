/** A JSON call to the push routes; never throws. `out` is the parsed body, {} when there is none. */
export async function pushApi(path: string, method: string, body?: object) {
  const res = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) }).catch(() => null);
  const out = ((await res?.json().catch(() => ({}))) ?? {}) as { error?: string; publicKey?: string };
  return { ok: !!res?.ok, out };
}
