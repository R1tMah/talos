import type { Metadata } from "next";
import { SystemDesignScreen } from "@/components/SystemDesignScreen";

export const metadata: Metadata = { title: "System Design Mocks · TALOS" };

export default function Page() {
  return <SystemDesignScreen />;
}
