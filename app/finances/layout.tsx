import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { createClient } from "@/utils/supabase/server";

export const metadata: Metadata = { title: "Finances · TALOS" };

/** Finances follows the user's Plaid switch; while it's off it sends you to Chat. */
export default async function FinancesSwitch({ children }: { children: ReactNode }) {
  const { data } = await createClient(await cookies()).rpc("feature_on", { p_feature: "plaid" });
  if (data !== true) redirect("/");
  return children;
}
