"use client";

import type { ReactNode } from "react";
import { ExamplesContext } from "@/lib/examples/ExamplesContext";

/** Turns on example numbers for empty cards inside it (lib/examples). Only onboarding's dashboard step mounts it. */
export function WithExamples({ children }: { children: ReactNode }) {
  return <ExamplesContext.Provider value>{children}</ExamplesContext.Provider>;
}
