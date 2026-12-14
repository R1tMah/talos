import { notFound } from "next/navigation";
import { OnboardingPreview } from "@/components/onboarding/OnboardingPreview";
import { FLAGS } from "@/lib/flags";

/** The owner's preview of onboarding (Settings > Preview onboarding). The page itself sends anyone else home. */
export default function OnboardingPreviewPage() {
  if (!FLAGS.onboarding) notFound();
  return <OnboardingPreview />;
}
