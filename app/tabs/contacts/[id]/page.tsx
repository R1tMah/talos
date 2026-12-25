"use client";

import { useParams } from "next/navigation";
import { ContactPage } from "@/components/contacts/ContactPage";

/** One contact: details, notes, follow-up, conversations and linked jobs. */
export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <ContactPage id={id} />;
}
