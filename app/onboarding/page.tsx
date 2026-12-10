import { notFound } from "next/navigation";
import { OnboardingFlow } from "@/components/onboarding/OnboardingFlow";
import { FLAGS } from "@/lib/flags";

/** The signed-in onboarding steps. Doesn't exist until the onboarding flag is on. */
export default function OnboardingPage() {
  if (!FLAGS.onboarding) notFound();
  return <OnboardingFlow />;
}
