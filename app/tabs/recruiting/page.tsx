import { redirect } from "next/navigation";
import { legacyHref } from "@/lib/legacyHref";

// recruiting was a screen with a switch; each tab is a page of its own now.
export default async function Page({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  redirect(legacyHref("recruiting", await searchParams));
}
