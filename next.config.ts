import { readdirSync } from "node:fs";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Nudges coding agents to apply Next.js security upgrades (set by `next upgrade --agent=security`).
    agentUpgrade: "security",
  },
  env: {
    // Stamped into Download backup's file, so it says which schema its rows came from.
    TALOS_LATEST_MIGRATION: readdirSync(`${process.cwd()}/supabase/migrations`).filter((f) => f.endsWith(".sql")).sort().at(-1)?.replace(/\.sql$/, "") ?? "",
  },
};

export default nextConfig;
