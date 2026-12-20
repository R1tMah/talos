import { NutritionScreen } from "@/components/NutritionScreen";
import { parseLibraryShow } from "@/lib/nutrition/parseLibraryShow";

export default async function Page({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const { show } = await searchParams;
  return <NutritionScreen tab="library" show={parseLibraryShow(show)} />;
}
