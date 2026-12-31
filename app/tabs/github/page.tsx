import type { Metadata } from "next";
import { GithubCommitsScreen } from "@/components/github/GithubCommitsScreen";
import { OwnerOnly } from "@/components/OwnerOnly";

export const metadata: Metadata = { title: "GitHub · TALOS" };

export default function Page() {
  return (
    <OwnerOnly tab="github" back="/tabs">
      <GithubCommitsScreen />
    </OwnerOnly>
  );
}
