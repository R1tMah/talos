/** How the refresh fetches one kind of source: a shared outside call, then each row's own result. */
export interface FetchPlan<S, Shared> {
  key: (s: S) => string | null;
  fetch: (s: S) => Promise<Shared>;
  /** One row's result from the shared answer; it may write rows of its own (jobs' items). */
  finish: (s: S, shared: Shared) => Promise<unknown>;
}

export type Outcome<S> = { source: S; ok: true; result: unknown } | { source: S; ok: false; error: unknown };

/**
 * Fetches each distinct key once and finishes every row of it from that one answer. A row
 * only ever gets the answer fetched for its own key, and each row succeeds or fails on its
 * own: a failed fetch fails every row of that key, a failed finish only its row. Sources with
 * no key are fetched alone.
 */
export async function refreshGrouped<S, Shared>(sources: readonly S[], plan: FetchPlan<S, Shared>): Promise<Outcome<S>[]> {
  const groups = new Map<string, S[]>();
  const alone: S[][] = [];
  for (const s of sources) {
    const k = plan.key(s);
    if (k === null) alone.push([s]);
    else groups.set(k, [...(groups.get(k) ?? []), s]);
  }
  const done = await Promise.all([...groups.values(), ...alone].map(async (rows): Promise<Outcome<S>[]> => {
    let shared: Shared;
    try {
      shared = await plan.fetch(rows[0]);
    } catch (error) {
      return rows.map((source) => ({ source, ok: false, error }));
    }
    return Promise.all(rows.map(async (source): Promise<Outcome<S>> => {
      try {
        return { source, ok: true, result: await plan.finish(source, shared) };
      } catch (error) {
        return { source, ok: false, error };
      }
    }));
  }));
  // Back in the order the sources came in.
  const bySource = new Map(done.flat().map((o) => [o.source, o]));
  return sources.map((s) => bySource.get(s)!);
}
