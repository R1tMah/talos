import { redirect } from "next/navigation";
import { journalCategoryHref } from "@/lib/journalCategoryHref";

/** Work was a screen of its own; it's a category of Journals now. */
export default function Page() {
  redirect(journalCategoryHref("journal"));
}
