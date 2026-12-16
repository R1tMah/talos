import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { ownerDb } from "@/lib/access/ownerDb";
import { LongTermRemindersScreen } from "@/components/LongTermReminders";

export default async function Page() {
  if ((await ownerDb()) instanceof NextResponse) redirect("/tabs");
  return <LongTermRemindersScreen />;
}
