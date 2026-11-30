import { redirect } from "next/navigation";
import { resumeHref, resumeSection } from "@/lib/resumeTab";

/**
 * Resume moved into Recruiting (/tabs/recruiting?tab=resume&section=…). The old address
 * (/tabs/resume?tab=base|bank|templates|files&template=<id>) still lands on the same section.
 */
export default async function Page({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const { tab, template } = await searchParams;
  redirect(resumeHref(resumeSection(tab), typeof template === "string" ? template : null));
}
