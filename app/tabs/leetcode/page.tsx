import type { Metadata } from "next";
import { LeetCodeScreen } from "@/components/LeetCodeScreen";

export const metadata: Metadata = { title: "LeetCode · TALOS" };

export default function Page() {
  return <LeetCodeScreen />;
}
