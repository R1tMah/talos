import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { NutritionScreen } from "@/components/NutritionScreen";
import { legacyNutritionHref } from "@/lib/nutrition/legacyNutritionHref";

export const metadata: Metadata = { title: "Nutrition · TALOS" };

export default async function Page({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const query = await searchParams;
  const to = legacyNutritionHref(query);
  if (to) redirect(to);
  return <NutritionScreen tab="log" date={typeof query.date === "string" ? query.date : undefined} />;
}
