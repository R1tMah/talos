import { redirect } from "next/navigation";
import { documentHref } from "@/lib/resumeTab";

// Documents moved into the Resume page; a saved link to one still opens it.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  redirect(documentHref((await params).id));
}
