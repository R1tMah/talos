import { Suspense } from "react";
import { PageSkeleton } from "@/components/Skeleton";
import { ResumeTab } from "./ResumeTab";

/** /tabs/resume?tab=base|bank|templates|files, plus &template=<id> to open Base on one template. */
export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ResumeTab />
    </Suspense>
  );
}
