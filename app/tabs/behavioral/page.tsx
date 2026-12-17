import { BehavioralScreen } from "@/components/BehavioralScreen";
import { OwnerOnly } from "@/components/OwnerOnly";

export default function Page() {
  return (
    <OwnerOnly tab="behavioral" back="/tabs">
      <BehavioralScreen />
    </OwnerOnly>
  );
}
