import { redirect } from "next/navigation";
import { ResumePage } from "@/components/resume/ResumePage";
import { legacyHref } from "@/lib/legacyHref";

// Addresses from before the Resume page (?tab=, ?section=, Base's ?template=) land on that tool.
export default async function Page({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const query = await searchParams;
  if (query.tab || query.section || query.template) redirect(legacyHref("resume", query));
  return <ResumePage documentsOpen={query.open === "documents"} />;
}
