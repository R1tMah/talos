import type { Metadata } from "next";
import { JournalImportScreen } from "@/components/JournalImportScreen";

export const metadata: Metadata = { title: "Import journal entries · TALOS" };

export default function Page() {
  return <JournalImportScreen />;
}
