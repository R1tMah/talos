import type { Metadata } from "next";
import type { ReactNode } from "react";
import { OwnerOnly } from "@/components/OwnerOnly";

export const metadata: Metadata = { title: "Learning · TALOS" };

// Every Learning screen, the list, a curriculum and a lesson, is the owner's (lib/ownerOnlyTabs.ts).
export default function LearningLayout({ children }: { children: ReactNode }) {
  return <OwnerOnly tab="learning" back="/tabs">{children}</OwnerOnly>;
}
