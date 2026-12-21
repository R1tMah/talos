import type { Metadata } from "next";
import { LongTermScreen } from "@/components/LongTerm";

export const metadata: Metadata = { title: "Seasons · TALOS" };

export default function Page() {
  return <LongTermScreen />;
}
