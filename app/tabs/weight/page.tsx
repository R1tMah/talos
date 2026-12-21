import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { WeightScreen } from "@/components/WeightScreen";

export const metadata: Metadata = { title: "Weight · TALOS" };

// Lifts used to be a tab here (?tab=lifts); it's its own tracker now.
export default async function Page({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  if ((await searchParams).tab === "lifts") redirect("/tabs/lifts");
  return <WeightScreen />;
}
