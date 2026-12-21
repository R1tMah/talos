import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { createClient } from "@/utils/supabase/server";

export const metadata: Metadata = { title: "Portfolio · TALOS" };

/** Portfolio follows the owner-only Portfolio switch; for anyone else it sends you to Tabs. */
export default async function PortfolioSwitch({ children }: { children: ReactNode }) {
  const { data } = await createClient(await cookies()).rpc("feature_on", { p_feature: "portfolio" });
  if (data !== true) redirect("/tabs");
  return children;
}
