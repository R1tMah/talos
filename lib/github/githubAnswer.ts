import { NextResponse } from "next/server";
import { GithubError } from "./GithubError";

const FRESH_MS = 60_000;
/** Only the owner's answers are ever here: both routes check ownerDb() first. */
const cache = new Map<string, { at: number; data: unknown }>();

const STATUS = { no_token: 503, rejected: 502, rate_limited: 429, failed: 502 } as const;

/** `load`'s answer as a response, kept for a minute under `key`; `force` reads GitHub again. A failure answers `{ error: GithubProblem }`. */
export async function githubAnswer(key: string, force: boolean, load: () => Promise<unknown>): Promise<NextResponse> {
  const hit = cache.get(key);
  if (!force && hit && Date.now() - hit.at < FRESH_MS) return NextResponse.json(hit.data);
  try {
    const data = await load();
    cache.set(key, { at: Date.now(), data });
    return NextResponse.json(data);
  } catch (e) {
    const problem = e instanceof GithubError ? e.problem : "failed";
    if (problem !== "no_token") console.error(`[github] ${String((e as Error)?.message ?? e).slice(0, 200)}`);
    return NextResponse.json({ error: problem }, { status: STATUS[problem] });
  }
}
