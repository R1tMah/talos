import { redirect } from "next/navigation";
import { RESUME_DOCUMENTS } from "@/lib/resumeTab";

// Documents is a compartment of the Resume page now.
export default function Page() {
  redirect(RESUME_DOCUMENTS);
}
