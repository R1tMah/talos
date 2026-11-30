"use client";

import { useParams } from "next/navigation";
import { JobPage } from "@/components/resume/JobPage";

/** One application: job description, resume files and Copy as prompt. */
export default function ApplicationPage() {
  const { id } = useParams<{ id: string }>();
  return <JobPage kind="application" id={id} />;
}
