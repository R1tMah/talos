import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./onboarding.css";

export const metadata: Metadata = { title: "Setup · TALOS" };

export default function OnboardingLayout({ children }: { children: ReactNode }) {
  return children;
}
