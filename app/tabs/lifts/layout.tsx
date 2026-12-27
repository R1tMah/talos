import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "Lifts · TALOS" };

/** Lifts (Liftoff and Hevy imports) is always on. The retired in-app logger's screens stay behind FLAGS.workout. */
export default function LiftsLayout({ children }: { children: ReactNode }) {
  return children;
}
