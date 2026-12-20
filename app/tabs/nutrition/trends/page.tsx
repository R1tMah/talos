import { NutritionScreen } from "@/components/NutritionScreen";

export default async function Page({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const { week } = await searchParams;
  return <NutritionScreen tab="trends" week={typeof week === "string" ? week : undefined} />;
}
