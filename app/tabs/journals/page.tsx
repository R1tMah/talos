import { redirect } from "next/navigation";
import { JournalScreen } from "@/components/JournalScreen";
import { journalScreenCategory } from "@/lib/journalScreenCategory";
import { legacyHref } from "@/lib/legacyHref";

export default async function Page({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const query = await searchParams;
  if (typeof query.tab === "string" && query.tab) redirect(legacyHref("journals", query));
  return <JournalScreen journal={journalScreenCategory(query.category)} />;
}
