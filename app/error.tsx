"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/errors/reportClientError";

/** A page that crashed while rendering: reported to the owner, with a way back in. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => reportClientError(error), [error]);
  return (
    <main className="screen">
      <p role="alert" className="muted">
        Something broke on this screen. It&apos;s been reported.{" "}
        <button type="button" className="btn btn-sm" onClick={() => retry()}>
          Try again
        </button>
      </p>
    </main>
  );
}
