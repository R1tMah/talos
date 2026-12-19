import { redirect } from "next/navigation";
import { nutritionHref } from "@/lib/nutrition/nutritionHref";

// Home's Foods card links here; it's a Food library segment now.
export default function Page() {
  redirect(nutritionHref("library", { show: "foods" }));
}
