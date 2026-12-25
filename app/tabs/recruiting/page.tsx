import { redirect } from "next/navigation";
import { RecruitingHome } from "@/components/recruiting/RecruitingHome";
import { legacyHref } from "@/lib/legacyHref";

// Bare /tabs/recruiting is the Recruiting overview. With a query it's an address from when
// Recruiting was a screen with a switch, and each tab is a page of its own now.
export default async function Page({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const query = await searchParams;
  if (Object.keys(query).length === 0) return <RecruitingHome />;
  redirect(legacyHref("recruiting", query));
}
