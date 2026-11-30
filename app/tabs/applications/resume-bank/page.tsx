import { redirect } from "next/navigation";
import { resumeHref } from "@/lib/resumeTab";

// The bank is a section of Recruiting's Resume tab now; old links land there. A static segment,
// so it still wins over /tabs/applications/[id].
export default function ResumeBankPage() {
  redirect(resumeHref("bank"));
}
