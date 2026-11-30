import { redirect } from "next/navigation";

// The bank is a section of the Resume tab now; old links land there. A static segment, so it
// still wins over /tabs/applications/[id].
export default function ResumeBankPage() {
  redirect("/tabs/resume?tab=bank");
}
