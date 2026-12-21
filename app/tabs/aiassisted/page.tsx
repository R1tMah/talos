import type { Metadata } from "next";
import { AiAssistedScreen } from "@/components/AiAssistedScreen";

export const metadata: Metadata = { title: "AI-Assisted Mocks · TALOS" };

export default function Page() {
  return <AiAssistedScreen />;
}
