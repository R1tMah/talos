import type { Instrumentation } from "next";

// Every server error lands in app_errors (Settings > Errors). Node only: the logger signs and
// verifies with node:crypto, and nothing here runs on the edge runtime.
export const onRequestError: Instrumentation.onRequestError = async (err, request) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportRequestError } = await import("./lib/errors/reportRequestError");
  await reportRequestError(err, request);
};
