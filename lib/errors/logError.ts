import type { Db } from "../agent/tools/Db";
import { createAdminClient } from "@/utils/supabase/admin";
import { alertOwner } from "./alertOwner";
import { clipError } from "./clipError";
import { describeError } from "./describeError";
import { errorFingerprint } from "./errorFingerprint";

export type ErrorSource = "server" | "client" | "cron";

export interface ErrorReport {
  source: ErrorSource;
  /** The thrown value; its message, stack and digest fill in whatever isn't given. */
  error?: unknown;
  message?: string;
  stack?: string | null;
  digest?: string | null;
  route?: string | null;
  userAgent?: string | null;
  /** Who it happened to; null when signed out or not known. */
  userId?: string | null;
}

/**
 * Records an error in app_errors (Settings > Errors) and, when it's a new kind, pushes it to
 * the owner. Never throws and never logs its own failure there: a broken logger must not
 * break the request it's reporting on, or loop. Its own failures go to the server console.
 * `admin` is for tests; by default it's the service key, the only role log_app_error allows.
 */
export async function logError(report: ErrorReport, admin: Db | null = createAdminClient(), alert = alertOwner): Promise<void> {
  try {
    if (!admin) return;
    const thrown = report.error === undefined ? null : describeError(report.error);
    const e = clipError({
      message: report.message ?? thrown?.message,
      stack: report.stack ?? thrown?.stack,
      digest: report.digest ?? thrown?.digest,
      route: report.route,
      userAgent: report.userAgent,
    });
    const userId = report.userId ?? null;
    const { data, error } = await admin.rpc("log_app_error", {
      p_source: report.source,
      p_message: e.message,
      p_fingerprint: errorFingerprint(e.message),
      p_user_id: userId ?? undefined,
      p_route: e.route ?? undefined,
      p_stack: e.stack ?? undefined,
      p_digest: e.digest ?? undefined,
      p_user_agent: e.userAgent ?? undefined,
    });
    if (error) throw new Error(error.message);
    if ((data as { alert?: unknown } | null)?.alert === true) await alert(admin, { message: e.message, route: e.route, userId });
  } catch (err) {
    console.error(`[errors] couldn't log an error: ${String((err as Error)?.message ?? err).slice(0, 200)}`);
  }
}
