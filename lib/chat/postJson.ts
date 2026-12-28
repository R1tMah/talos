/** POSTs JSON; the parsed answer, or null when there was none to read (offline, a crash). */
export async function postJson<T>(url: string, body: unknown): Promise<T | null> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    // A 429 from the spending cap or a 403 with AI off carries a card saying so; the per-minute 429 a bare "failed".
    return res.ok || res.status === 429 || res.status === 403 ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}
