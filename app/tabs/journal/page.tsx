import type { Metadata } from "next";
import { JournalScreen } from "@/components/JournalScreen";

export const metadata: Metadata = { title: "Work Journal · TALOS" };

export default function Page() {
  return <JournalScreen journal="journal" />;
}
