import { describeError } from "./describeError";

// One page load's worth: a component that throws on every render must not post forever.
let sent = 0;
const seen = new Set<string>();

/**
 * Posts a crash in the browser to /api/errors. Best effort: never throws, at most 10 a page
 * load, each message once. An error with a digest came from the server, which already
 * logged it with the real message (instrumentation.ts), so it isn't posted again.
 */
export function reportClientError(e: unknown) {
  try {
    const { message, stack, digest } = describeError(e);
    if (digest || sent >= 10 || seen.has(message)) return;
    sent++;
    seen.add(message);
    void fetch("/api/errors", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message: message.slice(0, 1000), stack: stack?.slice(0, 4000) ?? null, route: location.pathname }),
      keepalive: true,
    }).catch(() => {});
  } catch {}
}
