import type { Metadata } from "next";
import { OnboardingLogin } from "@/components/onboarding/OnboardingLogin";
import { PasswordLogin } from "@/components/PasswordLogin";
import { FLAGS } from "@/lib/flags";

export const metadata: Metadata = { title: "Sign in · TALOS" };

/** Signed out, every page lands here. With onboarding on, it's also the invite link's install page and signup. */
export default function LoginPage() {
  return FLAGS.onboarding ? <OnboardingLogin /> : <PasswordLogin />;
}
