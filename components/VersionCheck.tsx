"use client";

import { FLAGS } from "@/lib/flags";
import { useEffect, useRef, useState } from "react";
import { isUpdateAvailable } from "@/lib/isUpdateAvailable";
import { shouldCheckVersion } from "@/lib/shouldCheckVersion";
import { IconX } from "./Icons";

/**
 * Checks /api/version on app resume (throttled to 5 min) so iOS Home Screen PWAs that
 * stay frozen across deploys can offer a manual refresh without wiping active drafts.
 */
export function VersionCheck() {
  const commitSha = process.env.NEXT_PUBLIC_COMMIT_SHA ?? "";
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const lastCheckedAt = useRef<number | null>(null);
  const inFlight = useRef(false);
  const found = useRef(false);

  useEffect(() => {
    if (!FLAGS.automaticRequests || !commitSha) return;
    let cancelled = false;
    const check = async () => {
      if (cancelled || found.current || inFlight.current) return;
      const now = Date.now();
      if (!shouldCheckVersion(commitSha, document.visibilityState, lastCheckedAt.current, now)) return;
      lastCheckedAt.current = now;
      inFlight.current = true;
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { sha?: unknown };
        if (!cancelled && isUpdateAvailable(commitSha, data?.sha)) {
          found.current = true;
          setUpdateAvailable(true);
        }
      } catch {
        // Ignore offline/network errors during resume.
      } finally {
        inFlight.current = false;
      }
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("pageshow", check);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("pageshow", check);
    };
  }, [commitSha]);

  if (!updateAvailable || dismissed) return null;

  return (
    <div className="version-banner" role="status" aria-live="polite">
      <button type="button" className="version-banner-action" onClick={() => window.location.reload()}>
        <span className="version-banner-dot" aria-hidden />
        <span>Update available — Tap to refresh</span>
      </button>
      <button
        type="button"
        className="version-banner-dismiss"
        aria-label="Dismiss update notification"
        onClick={() => setDismissed(true)}
      >
        <IconX size={16} />
      </button>
    </div>
  );
}
