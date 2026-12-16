import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { ownerDb } from "@/lib/access/ownerDb";
import { FLAGS } from "@/lib/flags";

export default async function WatchLayout({ children }: { children: React.ReactNode }) {
  if (!FLAGS.betaWatch && (await ownerDb()) instanceof NextResponse) redirect("/tabs");
  return children;
}
