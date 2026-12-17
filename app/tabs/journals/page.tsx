import { redirect } from "next/navigation";
import { legacyHref } from "@/lib/legacyHref";

// Journals was one screen with a switch (?tab=personal|work|content|<custom id>); each is a page now.
export default async function Page({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  redirect(legacyHref("journals", await searchParams));
}
