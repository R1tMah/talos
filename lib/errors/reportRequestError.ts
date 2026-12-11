import { logError } from "./logError";
import { sessionUser } from "./sessionUser";

type Headers = { [key: string]: string | string[] | undefined };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

/**
 * instrumentation.ts's onRequestError: a route handler, server component, server action or
 * the proxy threw. The path is kept without its query string, which can carry tokens (the
 * connector's ?token=).
 */
export async function reportRequestError(err: unknown, request: { path: string; method: string; headers: Headers }) {
  await logError({
    source: "server",
    error: err,
    route: `${request.method} ${request.path.split(/[?#]/)[0]}`,
    userAgent: one(request.headers["user-agent"]),
    userId: await sessionUser(request.headers.cookie),
  });
}
