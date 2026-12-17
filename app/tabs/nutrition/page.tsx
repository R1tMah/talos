import { redirect } from "next/navigation";
import { NutritionScreen } from "@/components/NutritionScreen";

// Saved meals and Foods used to be views here (?view=…), and Lifts a tab (?tab=lifts).
export default async function Page({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const { view, tab } = await searchParams;
  if (tab === "lifts") redirect("/tabs/lifts");
  if (view === "meals" || view === "foods") redirect(`/tabs/nutrition/${view}`);
  return <NutritionScreen view="log" />;
}
