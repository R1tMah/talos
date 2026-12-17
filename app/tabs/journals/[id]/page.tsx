import { JournalScreen } from "@/components/JournalScreen";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <JournalScreen journal={{ id: (await params).id }} />;
}
