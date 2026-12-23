"use client";

import { useParams } from "next/navigation";
import { DocumentPage } from "@/components/documents/library/DocumentPage";

/** One library document: its working copy, versions and where each was used. */
export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <DocumentPage id={id} />;
}
