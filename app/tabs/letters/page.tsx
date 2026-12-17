import { redirect } from "next/navigation";
import { LettersScreen } from "@/components/LettersScreen";

// Opened letters used to be a tab here (?tab=opened).
export default async function Page({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  if ((await searchParams).tab === "opened") redirect("/tabs/letters/opened");
  return <LettersScreen view="sealed" />;
}
