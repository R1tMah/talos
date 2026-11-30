import { groupTab } from "@/lib/tabGroups";
import { RESUME_TAB } from "@/lib/resumeTab";
import { INTERVIEWS_TAB, Recruiting } from "./Recruiting";

export default async function Page({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const { tab } = await searchParams;
  const special = tab === INTERVIEWS_TAB ? "interviews" : tab === RESUME_TAB ? "resume" : null;
  return <Recruiting initial={groupTab("recruiting", tab)} special={special} />;
}
