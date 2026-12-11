import { logError, type ErrorSource } from "./logError";
import { sessionUser } from "./sessionUser";

/**
 * logError for an error a route handler caught and answered itself ("Failed", a 500), which
 * onRequestError never sees. The route is the request's method and path; the user is the
 * one given (a cron names whose run it was) or else the request's session.
 */
export async function logCaught(req: Request, error: unknown, opts: { source?: ErrorSource; userId?: string | null; message?: string } = {}) {
  const userId = opts.userId !== undefined ? opts.userId : await sessionUser(req.headers.get("cookie"));
  await logError({
    source: opts.source ?? "server",
    error,
    message: opts.message,
    route: `${req.method} ${new URL(req.url).pathname}`,
    userAgent: req.headers.get("user-agent"),
    userId,
  });
}
