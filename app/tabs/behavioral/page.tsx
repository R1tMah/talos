import type { Metadata } from "next";
import { BehavioralScreen } from "@/components/BehavioralScreen";
import { OwnerOnly } from "@/components/OwnerOnly";

export const metadata: Metadata = { title: "Behavioral · TALOS" };

export default function Page() {
  return (
    <OwnerOnly tab="behavioral" back="/tabs/prep">
      <BehavioralScreen />
    </OwnerOnly>
  );
}
