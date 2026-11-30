"use client";

import { useParams } from "next/navigation";
import { ResumeBuilder } from "@/components/resume/ResumeBuilder";

/** Tailor resume for one "to apply" item, before applying (laptop layout). */
export default function ToApplyResumePage() {
  const { id } = useParams<{ id: string }>();
  return <ResumeBuilder kind="reminder" id={id} />;
}
