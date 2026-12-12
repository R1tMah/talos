import { notFound } from "next/navigation";
import { SetupChecklist } from "@/components/onboarding/SetupChecklist";
import { FLAGS } from "@/lib/flags";

/** Settings > Setup checklist. Doesn't exist until the onboarding flag is on. */
export default function SetupChecklistPage() {
  if (!FLAGS.onboarding) notFound();
  return <SetupChecklist />;
}
