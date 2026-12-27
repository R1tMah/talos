import { readdirSync } from "node:fs";
import type { NextConfig } from "next";
import { peopleRedirects } from "./lib/people/peopleRedirects";

const nextConfig: NextConfig = {
  experimental: {
    // Nudges coding agents to apply Next.js security upgrades (set by `next upgrade --agent=security`).
    agentUpgrade: "security",
  },
  // The service worker must never be served from a cache: a stale one keeps old push handling.
  async headers() {
    return [{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] }];
  },
  async redirects() {
    return peopleRedirects;
  },
  // These routes read files from disk that nothing imports, so tracing wouldn't find them.
  outputFileTracingIncludes: {
    "/api/product-docs": ["./NOW.md", "./PRODUCT.md", "./DECISIONS.md", "./ROADMAP.md"],
    "/api/extension-package": ["./extension/**"],
  },
  env: {
    // Stamped into Download backup's file, so it says which schema its rows came from.
    TALOS_LATEST_MIGRATION: readdirSync(`${process.cwd()}/supabase/migrations`).filter((f) => f.endsWith(".sql")).sort().at(-1)?.replace(/\.sql$/, "") ?? "",
    NEXT_PUBLIC_COMMIT_SHA: process.env.VERCEL_GIT_COMMIT_SHA ?? "",
  },
};

export default nextConfig;
