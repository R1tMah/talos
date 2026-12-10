"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Registers public/sw.js (push notifications only) and follows its "go to this page"
 * message, sent when a notification is tapped and the worker can't navigate the page itself.
 */
export function ServiceWorker() {
  const router = useRouter();
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    const onMessage = (e: MessageEvent) => {
      const d = e.data as { type?: string; url?: string } | null;
      if (d?.type !== "talos:navigate" || typeof d.url !== "string") return;
      const u = new URL(d.url, location.origin);
      if (u.origin === location.origin) router.push(u.pathname + u.search);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [router]);
  return null;
}
