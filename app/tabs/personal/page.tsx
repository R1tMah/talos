import type { Metadata } from "next";
import { JournalScreen } from "@/components/JournalScreen";

export const metadata: Metadata = { title: "Personal Journal · TALOS" };

export default function Page() {
  return <JournalScreen journal="personal" />;
}
