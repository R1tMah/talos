import type { Metadata } from "next";
import { ApplicationsScreen } from "@/components/ApplicationsScreen";

export const metadata: Metadata = { title: "Applications · TALOS" };

export default function Page() {
  return <ApplicationsScreen />;
}
