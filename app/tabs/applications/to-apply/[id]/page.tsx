"use client";

import { useParams } from "next/navigation";
import { JobPage } from "@/components/resume/JobPage";

/** One "to apply" item: its job description and Copy as prompt, before applying. */
export default function ToApplyPage() {
  const { id } = useParams<{ id: string }>();
  return <JobPage kind="reminder" id={id} />;
}
