import { redirect } from "next/navigation";
import { resumeHref } from "@/lib/resumeTab";

// The bank is the Bullet Bank tracker now; old links land there. A static segment,
// so it still wins over /tabs/applications/[id].
export default function ResumeBankPage() {
  redirect(resumeHref("bank"));
}
