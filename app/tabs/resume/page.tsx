import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ResumeTab } from "@/components/resume/ResumeTab";
import { legacyHref } from "@/lib/legacyHref";

export const metadata: Metadata = { title: "Resume · TALOS" };

// The old ?tab=bank|templates|files (and ?section=) addresses land on those screens.
export default async function Page({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const query = await searchParams;
  if (query.tab || query.section) redirect(legacyHref("resume", query));
  return <ResumeTab section="base" />;
}
