import type { Metadata } from "next";
import { ExperiencesScreen } from "@/components/ExperiencesScreen";

export const metadata: Metadata = { title: "Recommendations · TALOS" };

export default function Page() {
  return <ExperiencesScreen view="recs" />;
}
