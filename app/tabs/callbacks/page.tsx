import type { Metadata } from "next";
import { CallbacksScreen } from "@/components/CallbacksScreen";

export const metadata: Metadata = { title: "Callbacks · TALOS" };

export default function Page() {
  return <CallbacksScreen />;
}
