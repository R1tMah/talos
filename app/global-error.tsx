"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/errors/reportClientError";

/**
 * The root layout itself crashed, so none of its styles are here: plain markup that reads in
 * light and dark alike.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => reportClientError(error), [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: 24, colorScheme: "light dark" }}>
        <title>TALOS</title>
        <p role="alert">TALOS hit an error. It&apos;s been reported.</p>
        <button type="button" onClick={() => retry()}>
          Try again
        </button>
      </body>
    </html>
  );
}
