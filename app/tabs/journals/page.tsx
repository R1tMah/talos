import { groupTab } from "@/lib/tabGroups";
import { Journals } from "./Journals";

export default async function Page({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const tab = (await searchParams).tab;
  return <Journals initial={groupTab("journals", tab)} initialRaw={typeof tab === "string" ? tab : null} />;
}
