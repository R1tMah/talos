import { GithubError } from "./GithubError";
import { githubResponseProblem } from "./githubResponseProblem";

/** One read of GitHub's API with the server's GITHUB_TOKEN. Server only. Throws a GithubError that never holds the token. */
export async function githubRequest<T>(path: string, graphql?: string): Promise<T> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new GithubError("no_token");
  const res = await fetch(`https://api.github.com${path}`, {
    method: graphql ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "TALOS personal tracker" },
    body: graphql ? JSON.stringify({ query: graphql }) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  const body: unknown = await res.json().catch(() => null);
  const problem = body === null ? "failed" : githubResponseProblem(res.status, res.headers, body);
  if (problem) throw new GithubError(problem, `GitHub returned ${res.status} (${problem})`);
  return body as T;
}
