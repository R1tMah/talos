"use client";

import { useParams } from "next/navigation";
import { ResumeBuilder } from "@/components/resume/ResumeBuilder";

/** Tailor resume for one application (laptop layout). */
export default function ApplicationResumePage() {
  const { id } = useParams<{ id: string }>();
  return <ResumeBuilder kind="application" id={id} />;
}
